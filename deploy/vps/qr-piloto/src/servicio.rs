use anyhow::{Context, Result, ensure};
use axum::{
    Json, Router,
    extract::State,
    http::{HeaderMap, StatusCode, header::AUTHORIZATION},
    response::IntoResponse,
    routing::{get, post},
};
use diesel::connection::SimpleConnection;
use diesel::RunQueryDsl;
use serde::{Deserialize, Serialize};
use std::{
    env, fs,
    io::{Read, Write},
    net::TcpStream,
    path::Path,
    sync::Arc,
    time::Duration,
};
use tokio::{
    net::TcpListener,
    sync::{Mutex, RwLock, watch},
};
use whatsapp_rust::wacore_binary::JidExt;
use whatsapp_rust::{InboundDurabilityHook, client::Client, prelude::*};
use whatsapp_rust_sqlite_storage::{SqliteDatabase, SqliteDatabaseConfig};
use zeroize::Zeroizing;

const LINEA_AUTORIZADA: &str = "573247760836";
const CUENTA_CRM: &str = "waweb_rust_pilot";
const DATOS: &str = "/datos";

#[derive(diesel::QueryableByName)]
struct VersionCifrador {
    #[diesel(sql_type = diesel::sql_types::Text)]
    cipher_version: String,
}

#[derive(Clone, Serialize)]
struct Estado {
    state: String,
    qr: Option<String>,
    phone: Option<String>,
    error: Option<String>,
}

impl Estado {
    fn nuevo() -> Self {
        Self {
            state: "disconnected".into(),
            qr: None,
            phone: None,
            error: None,
        }
    }
}

#[derive(Default)]
struct SesionActiva {
    client: Option<Arc<Client>>,
    detener: Option<watch::Sender<bool>>,
    generacion: u64,
}

#[derive(Clone)]
struct Servicio {
    token: Arc<String>,
    crm_endpoint: Arc<String>,
    crm_token: Arc<String>,
    estado: Arc<RwLock<Estado>>,
    sesion: Arc<Mutex<SesionActiva>>,
}

struct EntregarAlCrm {
    cliente: reqwest::Client,
    endpoint: String,
    token: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MensajeEntrante<'a> {
    account_id: &'static str,
    remote_jid: &'a str,
    wa_message_id: &'a str,
    sender_name: String,
    timestamp: u64,
    text: &'a str,
}

#[async_trait::async_trait]
impl InboundDurabilityHook for EntregarAlCrm {
    async fn on_messages(
        &self,
        _: Arc<Client>,
        lote: &[InboundMessage],
    ) -> std::result::Result<(), Box<dyn std::error::Error + Send + Sync>> {
        for mensaje in lote {
            let origen = &mensaje.info.source;
            if origen.is_from_me
                || origen.is_group
                || origen.chat.is_group()
                || mensaje.info.is_status_stanza
            {
                continue;
            }
            let remote_jid = origen.chat.to_non_ad_string();
            let Some(numero) = remote_jid.strip_suffix("@s.whatsapp.net") else {
                // El piloto acepta solo identidades telefónicas individuales conocidas.
                continue;
            };
            if !(7..=15).contains(&numero.len()) || !numero.bytes().all(|b| b.is_ascii_digit()) {
                continue;
            }
            let Some(texto) = mensaje.message.text_content() else {
                continue;
            };
            if texto.trim().is_empty() || mensaje.info.id.as_str().is_empty() {
                continue;
            }

            let cuerpo = MensajeEntrante {
                account_id: CUENTA_CRM,
                remote_jid: &remote_jid,
                wa_message_id: mensaje.info.id.as_str(),
                sender_name: mensaje.info.push_name.to_string(),
                timestamp: mensaje.info.timestamp.as_secs().try_into().unwrap_or_default(),
                text: texto,
            };
            let respuesta = self
                .cliente
                .post(&self.endpoint)
                .bearer_auth(&self.token)
                .json(&cuerpo)
                .send()
                .await?;
            if !respuesta.status().is_success() {
                return Err(std::io::Error::other("El CRM no confirmó el mensaje entrante").into());
            }
        }
        Ok(())
    }
}

fn cargar_clave(path: &Path) -> Result<Zeroizing<String>> {
    let valor =
        Zeroizing::new(fs::read_to_string(path).context("Falta una clave privada del almacén")?);
    let limpia = valor.trim();
    ensure!(
        limpia.len() == 64 && limpia.bytes().all(|b| b.is_ascii_hexdigit()),
        "Clave SQLCipher inválida"
    );
    Ok(Zeroizing::new(limpia.to_owned()))
}

async fn abrir_sesion() -> Result<SqliteStore> {
    let path = Path::new(DATOS).join("sesion.db");
    let clave = cargar_clave(&Path::new(DATOS).join("sesion.key"))?;
    let config = SqliteDatabaseConfig::default()
        .with_read_pool_size(0)
        .with_connection_init(move |conexion| {
            let comando = Zeroizing::new(format!("PRAGMA key = '{}';", clave.as_str()));
            conexion.batch_execute(&comando)?;
            let cifrador = diesel::sql_query("PRAGMA cipher_version").load::<VersionCifrador>(conexion)?;
            if !cifrador.first().is_some_and(|version| !version.cipher_version.trim().is_empty()) {
                return Err(std::io::Error::other("La sesión requiere SQLCipher habilitado").into());
            }
            diesel::sql_query("SELECT count(*) FROM sqlite_master").execute(conexion)?;
            Ok(())
        });
    Ok(
        SqliteDatabase::open(path.to_str().context("Ruta de sesión inválida")?, config)
            .await?
            .store(1),
    )
}

fn numero_conectado(client: &Client) -> bool {
    client.pn().is_some_and(|pn| {
        pn.to_non_ad_string().strip_suffix("@s.whatsapp.net") == Some(LINEA_AUTORIZADA)
    })
}

fn autorizar(headers: &HeaderMap, esperado: &str) -> bool {
    headers
        .get(AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| value == format!("Bearer {esperado}"))
}

async fn obtener_estado(estado: &RwLock<Estado>) -> Estado {
    estado.read().await.clone()
}

async fn health() -> impl IntoResponse {
    (StatusCode::OK, Json(serde_json::json!({"ok": true})))
}

async fn status(State(servicio): State<Servicio>, headers: HeaderMap) -> impl IntoResponse {
    if !autorizar(&headers, &servicio.token) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({"error":"unauthorized"})),
        )
            .into_response();
    }
    (StatusCode::OK, Json(obtener_estado(&servicio.estado).await)).into_response()
}

async fn conectar(State(servicio): State<Servicio>, headers: HeaderMap) -> impl IntoResponse {
    if !autorizar(&headers, &servicio.token) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({"error":"unauthorized"})),
        )
            .into_response();
    }
    let mut activa = servicio.sesion.lock().await;
    if activa.client.is_some() {
        return (StatusCode::OK, Json(obtener_estado(&servicio.estado).await)).into_response();
    }
    let (detener, mut parada) = watch::channel(false);
    let estado_qr = servicio.estado.clone();
    let estado_conexion = servicio.estado.clone();
    let detener_conexion = detener.clone();
    let estado_salida = servicio.estado.clone();
    let detener_error = detener.clone();
    let entrega = EntregarAlCrm {
        cliente: reqwest::Client::builder()
            .timeout(Duration::from_secs(12))
            .build()
            .unwrap_or_default(),
        endpoint: servicio.crm_endpoint.as_str().to_owned(),
        token: servicio.crm_token.as_str().to_owned(),
    };
    let bot = async {
        Ok::<_, anyhow::Error>(Bot::builder()
            .with_backend(abrir_sesion().await?)
            .with_inbound_durability_hook(entrega)
            .with_presence_policy(whatsapp_rust::PresencePolicy::Manual)
            .on_qr_code(move |qr, _| {
                let estado = estado_qr.clone();
                async move {
                    let mut estado = estado.write().await;
                    estado.state = "qr".into();
                    estado.qr = Some(qr);
                    estado.phone = None;
                    estado.error = None;
                }
            })
            .on_connected(move |client| {
                let estado = estado_conexion.clone();
                let detener = detener_conexion.clone();
                async move {
                    let mut estado = estado.write().await;
                    if numero_conectado(&client) {
                        estado.state = "ready".into();
                        estado.qr = None;
                        estado.phone = Some(LINEA_AUTORIZADA.into());
                        estado.error = None;
                    } else {
                        estado.state = "auth_failure".into();
                        estado.qr = None;
                        estado.phone = None;
                        estado.error = Some("La sesión vinculada no es +57 324 776 0836; se detuvo por seguridad.".into());
                        client.set_auto_reconnect(false);
                        let _ = detener.send(true);
                    }
                }
            })
            .on_logged_out(move |_| {
                let estado = estado_salida.clone();
                let detener = detener_error.clone();
                async move {
                    let mut estado = estado.write().await;
                    estado.state = "auth_failure".into();
                    estado.qr = None;
                    estado.phone = None;
                    estado.error = Some("WhatsApp cerró la sesión. Genera un QR nuevo desde esta página.".into());
                    let _ = detener.send(true);
                }
            })
            .build()
            .await?)
    }.await;
    let bot = match bot {
        Ok(bot) => bot,
        Err(_) => {
            let mut estado = servicio.estado.write().await;
            estado.state = "auth_failure".into();
            estado.qr = None;
            estado.error = Some(
                "No se pudo iniciar la sesión del piloto. Revisa el servicio y vuelve a intentar."
                    .into(),
            );
            return (
                StatusCode::SERVICE_UNAVAILABLE,
                Json(serde_json::json!({"error":"No se pudo iniciar la sesión."})),
            )
                .into_response();
        }
    };
    let mut handle = bot.spawn();
    let client = handle.client();
    activa.generacion = activa.generacion.wrapping_add(1);
    let generacion = activa.generacion;
    activa.client = Some(client.clone());
    activa.detener = Some(detener);
    {
        let mut estado = servicio.estado.write().await;
        estado.state = "starting".into();
        estado.qr = None;
        estado.phone = None;
        estado.error = None;
    }
    let sesion = servicio.sesion.clone();
    let estado = servicio.estado.clone();
    tokio::spawn(async move {
        tokio::select! {
            _resultado = &mut handle => {},
            _ = parada.changed() => {
                client.shutdown().await;
                let _ = handle.await;
            }
        }
        let mut activa = sesion.lock().await;
        if activa.generacion == generacion {
            activa.client = None;
            activa.detener = None;
        }
        drop(activa);
        let mut estado = estado.write().await;
        if estado.state != "auth_failure" {
            estado.state = "disconnected".into();
            estado.qr = None;
            estado.phone = None;
            estado.error = None;
        }
    });
    (StatusCode::OK, Json(obtener_estado(&servicio.estado).await)).into_response()
}

async fn desconectar(State(servicio): State<Servicio>, headers: HeaderMap) -> impl IntoResponse {
    if !autorizar(&headers, &servicio.token) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({"error":"unauthorized"})),
        )
            .into_response();
    }
    let activa = servicio.sesion.lock().await;
    if let Some(detener) = &activa.detener {
        let _ = detener.send(true);
    }
    drop(activa);
    {
        let mut estado = servicio.estado.write().await;
        estado.state = "disconnected".into();
        estado.qr = None;
        estado.phone = None;
        estado.error = None;
    }
    (StatusCode::OK, Json(obtener_estado(&servicio.estado).await)).into_response()
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Envio {
    #[serde(rename = "accountId")]
    account_id: String,
    recipient: String,
    text: String,
}

async fn enviar(
    State(servicio): State<Servicio>,
    headers: HeaderMap,
    Json(envio): Json<Envio>,
) -> impl IntoResponse {
    if !autorizar(&headers, &servicio.token) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({"error":"unauthorized"})),
        )
            .into_response();
    }
    if envio.account_id != CUENTA_CRM
        || envio.text.trim().is_empty()
        || envio.text.chars().count() > 4096
    {
        return (
            StatusCode::UNPROCESSABLE_ENTITY,
            Json(serde_json::json!({"error":"invalid_message"})),
        )
            .into_response();
    }
    if !(7..=15).contains(&envio.recipient.len())
        || !envio.recipient.bytes().all(|b| b.is_ascii_digit())
    {
        return (
            StatusCode::UNPROCESSABLE_ENTITY,
            Json(serde_json::json!({"error":"invalid_recipient"})),
        )
            .into_response();
    }
    let client = servicio.sesion.lock().await.client.clone();
    let Some(client) =
        client.filter(|client| client.is_session_ready() && numero_conectado(client))
    else {
        return (
            StatusCode::CONFLICT,
            Json(serde_json::json!({"error":"line_not_ready"})),
        )
            .into_response();
    };
    let destino: whatsapp_rust::Jid = match format!("{}@s.whatsapp.net", envio.recipient).parse() {
        Ok(destino) => destino,
        Err(_) => {
            return (
                StatusCode::UNPROCESSABLE_ENTITY,
                Json(serde_json::json!({"error":"invalid_recipient"})),
            )
                .into_response();
        }
    };
    let resultado = tokio::time::timeout(
        Duration::from_secs(25),
        client.send_message(destino, wa::Message::text(envio.text)),
    )
    .await;
    match resultado {
        Ok(Ok(enviado)) => (
            StatusCode::OK,
            Json(serde_json::json!({"messageId":enviado.message_id.as_str()})),
        )
            .into_response(),
        _ => (
            StatusCode::BAD_GATEWAY,
            Json(serde_json::json!({"error":"send_unconfirmed"})),
        )
            .into_response(),
    }
}

pub async fn servir() -> Result<()> {
    let token =
        env::var("WHATSAPP_RUST_API_TOKEN").context("Falta el token interno del servicio")?;
    let crm_endpoint = env::var("WHATSAPP_RUST_CRM_URL").context("Falta la URL interna del CRM")?;
    let crm_token =
        env::var("WHATSAPP_RUST_CRM_TOKEN").context("Falta el token interno del CRM")?;
    let linea = env::var("WHATSAPP_RUST_PHONE").unwrap_or_else(|_| LINEA_AUTORIZADA.into());
    ensure!(
        token.len() >= 32 && crm_token.len() >= 32,
        "Los secretos internos son demasiado cortos"
    );
    ensure!(token != crm_token, "Los secretos internos deben ser distintos");
    ensure!(
        linea == LINEA_AUTORIZADA,
        "El número permitido no coincide con el piloto"
    );
    fs::create_dir_all(DATOS).context("No se pudo preparar el almacenamiento persistente")?;
    let servicio = Servicio {
        token: Arc::new(token),
        crm_endpoint: Arc::new(crm_endpoint),
        crm_token: Arc::new(crm_token),
        estado: Arc::new(RwLock::new(Estado::nuevo())),
        sesion: Arc::new(Mutex::new(SesionActiva::default())),
    };
    let app = Router::new()
        .route("/health", get(health))
        .route("/status", get(status))
        .route("/connect", post(conectar))
        .route("/stop", post(desconectar))
        .route("/send", post(enviar))
        .with_state(servicio);
    let listener = TcpListener::bind("0.0.0.0:8080").await?;
    axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}

pub fn healthcheck() -> Result<()> {
    let mut stream =
        TcpStream::connect_timeout(&"127.0.0.1:8080".parse()?, Duration::from_secs(2))?;
    stream.set_read_timeout(Some(Duration::from_secs(2)))?;
    stream.write_all(b"GET /health HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n")?;
    let mut response = String::new();
    stream.read_to_string(&mut response)?;
    ensure!(
        response.starts_with("HTTP/1.1 200") || response.starts_with("HTTP/1.0 200"),
        "El servicio no está sano"
    );
    Ok(())
}
