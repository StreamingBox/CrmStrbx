mod registro;
mod servicio;

use anyhow::{Context, Result, bail, ensure};
use diesel::{connection::SimpleConnection, prelude::*};
use qrcode::{QrCode, render::unicode::Dense1x2};
use registro::{Evento, Registro};
use std::{
    env, fs,
    path::Path,
    sync::Arc,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tokio::{
    io::{AsyncBufReadExt, BufReader},
    sync::watch,
};
use whatsapp_rust::wacore_binary::JidExt;
use whatsapp_rust::{InboundDurabilityHook, client::Client, prelude::*};
use whatsapp_rust_sqlite_storage::{SqliteDatabase, SqliteDatabaseConfig};
use zeroize::Zeroizing;

const DATOS: &str = "/datos";
const VINCULACION_MAXIMA: Duration = Duration::from_secs(300);

fn numero_valido(numero: &str) -> bool {
    (8..=15).contains(&numero.len())
        && !numero.starts_with('0')
        && numero.bytes().all(|b| b.is_ascii_digit())
}

fn clave(path: &Path) -> Result<Zeroizing<String>> {
    let valor =
        Zeroizing::new(fs::read_to_string(path).context("Falta un archivo privado de clave")?);
    let limpia = valor.trim();
    ensure!(
        limpia.len() == 64 && limpia.bytes().all(|b| b.is_ascii_hexdigit()),
        "Clave de ensayo inválida"
    );
    Ok(Zeroizing::new(limpia.to_owned()))
}

async fn abrir_sesion(path: &Path, clave: Zeroizing<String>) -> Result<SqliteStore> {
    let config = SqliteDatabaseConfig::default()
        .with_read_pool_size(0)
        .with_connection_init(move |conexion| {
            let comando = Zeroizing::new(format!("PRAGMA key = '{}';", clave.as_str()));
            conexion.batch_execute(&comando)?;
            diesel::sql_query("SELECT count(*) FROM sqlite_master").execute(conexion)?;
            Ok(())
        });
    Ok(
        SqliteDatabase::open(path.to_str().context("Ruta de sesión inválida")?, config)
            .await?
            .store(1),
    )
}

fn cuenta_correcta(client: &Client, numero: &str) -> bool {
    client
        .pn()
        .is_some_and(|pn| pn.to_non_ad_string().strip_suffix("@s.whatsapp.net") == Some(numero))
}

struct Recibidos(Arc<Registro>);

#[async_trait::async_trait]
impl InboundDurabilityHook for Recibidos {
    async fn on_messages(
        &self,
        _: Arc<Client>,
        lote: &[InboundMessage],
    ) -> std::result::Result<(), Box<dyn std::error::Error + Send + Sync>> {
        let eventos: Vec<_> = lote
            .iter()
            .filter(|m| {
                !m.info.source.is_group
                    && !m.info.source.chat.is_group()
                    && !m.info.is_status_stanza
            })
            .map(|m| {
                Evento::nuevo(
                    &m.info.source.chat.to_non_ad_string(),
                    &m.info.source.sender.to_non_ad_string(),
                    m.info.id.as_str(),
                    m.info.source.is_from_me,
                    m.message
                        .text_content()
                        .is_some_and(|t| t.starts_with("STRBX PRUEBA ")),
                )
            })
            .collect();
        let registro = self.0.clone();
        tokio::task::spawn_blocking(move || registro.guardar(&eventos)).await??;
        Ok(())
    }
}

async fn probar_envio(
    client: &Client,
    registro: &Registro,
    numero: &str,
    destino: &Jid,
) -> Result<()> {
    if !client.is_session_ready() || !cuenta_correcta(client, numero) {
        println!("Envío deshabilitado. Espera la conexión de la línea de ensayo.");
        return Ok(());
    }
    let ahora = SystemTime::now()
        .duration_since(UNIX_EPOCH)?
        .as_secs()
        .try_into()?;
    let Some(id) = registro.reservar_envio(ahora)? else {
        println!(
            "Pausa de ensayo activa. Espera 60 segundos entre envíos. Máximo seis en 24 horas."
        );
        return Ok(());
    };
    let texto = wa::Message::text(format!("STRBX PRUEBA {id}"));
    if matches!(
        tokio::time::timeout(
            Duration::from_secs(20),
            client.send_message(destino.clone(), texto)
        )
        .await,
        Ok(Ok(_))
    ) {
        registro.confirmar_envio(id)?;
        println!("Prueba {id} enviada. Comprueba la recepción en el teléfono.");
    } else {
        println!("Prueba {id} en estado incierto. Coteja ambos teléfonos antes de otro intento.");
    }
    Ok(())
}

async fn piloto() -> Result<()> {
    let numero = env::var("STRBX_QR_LINEA").context("Falta STRBX_QR_LINEA")?;
    let receptor = env::var("STRBX_QR_DESTINO").context("Falta STRBX_QR_DESTINO")?;
    ensure!(
        numero_valido(&numero) && numero_valido(&receptor) && numero != receptor,
        "Configura dos números de ensayo distintos en formato internacional, solo dígitos"
    );
    let destino: Jid = format!("{receptor}@s.whatsapp.net").parse()?;
    let dir = Path::new(DATOS);
    let registro = Arc::new(Registro::abrir(
        &dir.join("registro.db"),
        &clave(&dir.join("registro.key"))?,
    )?);
    let sesion = abrir_sesion(&dir.join("sesion.db"), clave(&dir.join("sesion.key"))?).await?;
    let (parar, mut parada) = watch::channel(false);
    let parada_por_cuenta = parar.clone();
    let parada_por_evento = parar.clone();
    let numero_esperado = numero.clone();
    let (vinculado, mut vinculo) = watch::channel(false);
    let bot = Bot::builder()
        .with_backend(sesion)
        .with_inbound_durability_hook(Recibidos(registro.clone()))
        .with_presence_policy(whatsapp_rust::PresencePolicy::Manual)
        .on_qr_code(|valor, _| async move {
            if let Ok(qr) = QrCode::new(valor) {
                println!(
                    "Escanea el QR desde Dispositivos vinculados de la línea nueva de ensayo."
                );
                let dibujo = qr
                    .render::<Dense1x2>()
                    .module_dimensions(1, 1)
                    .quiet_zone(true)
                    .build();
                for linea in dibujo.lines() {
                    println!("\x1b[30;47m{linea}\x1b[0m");
                }
            }
        })
        .on_connected(move |client| {
            let parar = parada_por_cuenta.clone();
            let numero = numero_esperado.clone();
            let vinculado = vinculado.clone();
            async move {
                if cuenta_correcta(&client, &numero) {
                    let _ = vinculado.send(true);
                    println!("Línea autenticada. Comandos: estado, enviar, salir.");
                } else {
                    eprintln!("La sesión no coincide con la línea de ensayo. Se detendrá.");
                    let _ = parar.send(true);
                }
            }
        })
        .on_logged_out(move |_| {
            let parar = parar.clone();
            async move {
                println!("La línea se desvinculó. Se detendrá para revisión.");
                let _ = parar.send(true);
            }
        })
        .on_event_for(
            &[
                EventKind::TemporaryBan,
                EventKind::StreamReplaced,
                EventKind::ClientOutdated,
                EventKind::ConnectFailure,
                EventKind::PairingQrCodesExhausted,
            ],
            move |_, client| {
                let parar = parada_por_evento.clone();
                async move {
                    client.set_auto_reconnect(false);
                    eprintln!(
                        "WhatsApp informó un problema de conexión o vinculación. Se detendrá."
                    );
                    let _ = parar.send(true);
                }
            },
        )
        .build()
        .await?;
    let mut bot = bot.spawn();
    let client = bot.client();
    let mut comandos = BufReader::new(tokio::io::stdin()).lines();
    let ajustar = tokio::time::sleep(VINCULACION_MAXIMA);
    tokio::pin!(ajustar);
    let resultado = loop {
        tokio::select! {
            _ = &mut bot => return Ok(()),
            _ = tokio::signal::ctrl_c() => break Ok(()),
            _ = parada.changed() => break Ok(()),
            _ = &mut ajustar, if !*vinculo.borrow() => {
                if !*vinculo.borrow() {
                    println!("Terminó el tiempo de vinculación. Puedes abrir un nuevo intento a mano.");
                    break Ok(());
                }
            }
            cambio = vinculo.changed(), if !*vinculo.borrow() => {
                if cambio.is_err() { break Ok(()); }
            }
            linea = comandos.next_line() => match linea {
                Ok(Some(comando)) => match comando.trim() {
                    "estado" => match registro.resumen() {
                        Ok((entradas, propios, ensayo, inciertos)) => {
                            let lista = client.is_session_ready() && cuenta_correcta(&client, &numero);
                            println!("Conectada={lista} entrantes={entradas} propios={propios} pruebas={ensayo} inciertos={inciertos}");
                        }
                        Err(error) => break Err(error),
                    },
                    "enviar" => if let Err(error) = probar_envio(&client, &registro, &numero, &destino).await {
                        break Err(error);
                    },
                    "salir" => break Ok(()),
                    _ => println!("Comandos: estado, enviar, salir."),
                },
                Ok(None) => break Ok(()),
                Err(error) => break Err(error.into()),
            }
        }
    };
    drop(client);
    bot.shutdown().await.into_result()?;
    resultado
}

async fn ejecutar() -> Result<()> {
    match env::args().nth(1).as_deref() {
        Some("verificar") => {
            let ruta = env::var("STRBX_QR_VERIFICACION").unwrap_or_else(|_| DATOS.to_owned());
            let dir = Path::new(&ruta);
            fs::create_dir(dir).context("La verificación requiere un directorio nuevo")?;
            let simulada = Zeroizing::new("1234567890abcdef".repeat(4));
            registro::verificar_sin_red(dir, &simulada)?;
            let sesion = dir.join("sesion.db");
            drop(abrir_sesion(&sesion, Zeroizing::new((*simulada).clone())).await?);
            let cabecera = fs::read(&sesion)?;
            ensure!(
                cabecera.len() >= 16 && !cabecera.starts_with(b"SQLite format 3\0"),
                "La sesión no quedó cifrada"
            );
            println!(
                "Verificación correcta. Sesión cifrada, deduplicación y límites persistentes."
            );
            Ok(())
        }
        Some("piloto") => piloto().await,
        Some("servicio") => servicio::servir().await,
        Some("healthcheck") => servicio::healthcheck(),
        _ => bail!("Usa verificar o piloto"),
    }
}

#[tokio::main(worker_threads = 2)]
async fn main() {
    // El error detallado del proveedor puede contener IDs o datos de sesión.
    if ejecutar().await.is_err() {
        eprintln!(
            "Se detuvo el piloto. Revisa la configuración, los archivos de clave y el estado de la sesión."
        );
        std::process::exit(1);
    }
}
