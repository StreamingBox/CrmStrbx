use anyhow::{Context, Result, ensure};
use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, State},
    http::{HeaderMap, StatusCode, header::AUTHORIZATION},
    response::IntoResponse,
    routing::{get, post},
};
use diesel::connection::SimpleConnection;
use diesel::RunQueryDsl;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::VecDeque,
    env, fs,
    io::{Read, Write},
    net::TcpStream,
    path::Path,
    sync::{Arc, atomic::{AtomicU64, Ordering}},
    time::Duration,
};
use tokio::{
    net::TcpListener,
    sync::{Mutex, RwLock, watch},
};
use whatsapp_rust::wacore_binary::JidExt;
use whatsapp_rust::download::{DownloadLimits, Downloadable, MediaType};
use whatsapp_rust::media::{self, AudioOptions, DocumentOptions, ImageOptions, VideoOptions};
use whatsapp_rust::{InboundDurabilityHook, client::Client, prelude::*};
use whatsapp_rust_sqlite_storage::{SqliteDatabase, SqliteDatabaseConfig};
use zeroize::Zeroizing;

const LINEA_AUTORIZADA: &str = "573247760836";
const CUENTA_CRM: &str = "waweb_rust_pilot";
const DATOS: &str = "/datos";
const MAX_ARCHIVO_BYTES: u64 = 16 * 1024 * 1024;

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
    linea: Arc<String>,
    cuenta: Arc<String>,
    observacion: bool,
    inicio: u64,
    recibidos: Arc<AtomicU64>,
    auditoria: Arc<Mutex<VecDeque<RegistroObservacion>>>,
}

struct EntregarAlCrm {
    cliente: reqwest::Client,
    endpoint: String,
    token: String,
    cuenta: String,
    observacion: bool,
    recibidos: Arc<AtomicU64>,
    auditoria: Arc<Mutex<VecDeque<RegistroObservacion>>>,
}

// Solo metadatos para comparar la entrega con el CRM, sin texto ni teléfonos.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct RegistroObservacion {
    huella: String,
    tipo: &'static str,
    grupo: bool,
    propio: bool,
    timestamp: u64,
}

fn tipo_observado(mensaje: &InboundMessage) -> &'static str {
    let base = mensaje.message.get_base_message();
    if base.reaction_message.is_set() { return "reaction"; }
    if base.protocol_message.is_set() || base.edited_message.is_set() { return "protocol"; }
    if let Some(adjunto) = adjunto_de(mensaje) { return adjunto.kind; }
    if mensaje.message.text_content().is_some() { return "text"; }
    "other"
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AdjuntoEntrante {
    kind: &'static str,
    mime_type: Option<String>,
    file_name: Option<String>,
    caption: Option<String>,
    data_base64: Option<String>,
    fetch_error: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MensajeEntrante {
    account_id: String,
    remote_jid: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    phone: Option<String>,
    wa_message_id: String,
    sender_name: String,
    timestamp: u64,
    text: Option<String>,
    media: Option<AdjuntoEntrante>,
}

fn telefono_de(jid: &str) -> Option<String> {
    let numero = jid.strip_suffix("@s.whatsapp.net")?;
    ((7..=15).contains(&numero.len()) && numero.bytes().all(|b| b.is_ascii_digit()))
        .then(|| numero.to_owned())
}

fn es_lid(jid: &str) -> bool {
    jid.strip_suffix("@lid").is_some_and(|id|
        (1..=30).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_digit())
    )
}

// Conserva el identificador de WhatsApp cuando no se conoce el teléfono.
// Un LID no es un número telefónico y nunca se convierte en uno por sus dígitos.
async fn identidad_individual(cliente: &Client, mensaje: &InboundMessage) -> Option<(String, Option<String>)> {
    let origen = &mensaje.info.source;
    let chat = origen.chat.to_non_ad_string();
    let alterno = origen.sender_alt.as_ref().map(|jid| jid.to_non_ad_string());
    let lid = if es_lid(&chat) {
        Some(chat.clone())
    } else {
        alterno.as_ref().filter(|jid| es_lid(jid)).cloned()
    };
    let mut telefono = telefono_de(&chat).or_else(|| alterno.as_deref().and_then(telefono_de));
    if let Some(lid) = lid {
        if telefono.is_none() && es_lid(&chat) {
            if let Ok(Some(entrada)) = cliente.get_lid_pn_entry(&origen.chat).await {
                let numero = entrada.phone_number.as_ref();
                if (7..=15).contains(&numero.len()) && numero.bytes().all(|b| b.is_ascii_digit()) {
                    telefono = Some(numero.to_owned());
                }
            }
        }
        return Some((lid, telefono));
    }
    telefono.map(|numero| (chat, Some(numero)))
}

struct Adjunto<'a> {
    kind: &'static str,
    downloadable: &'a dyn Downloadable,
    mime_type: Option<String>,
    file_name: Option<String>,
}

fn adjunto_de(mensaje: &InboundMessage) -> Option<Adjunto<'_>> {
    let base = mensaje.message.get_base_message();
    if let Some(media) = base.image_message.as_option() {
        return Some(Adjunto { kind: "image", downloadable: media, mime_type: media.mimetype.clone(), file_name: None });
    }
    if let Some(media) = base.audio_message.as_option() {
        return Some(Adjunto { kind: "audio", downloadable: media, mime_type: media.mimetype.clone(), file_name: None });
    }
    if let Some(media) = base.video_message.as_option() {
        return Some(Adjunto { kind: "video", downloadable: media, mime_type: media.mimetype.clone(), file_name: None });
    }
    if let Some(media) = base.document_message.as_option() {
        return Some(Adjunto { kind: "document", downloadable: media, mime_type: media.mimetype.clone(), file_name: media.file_name.clone() });
    }
    if let Some(media) = base.sticker_message.as_option() {
        return Some(Adjunto { kind: "sticker", downloadable: media, mime_type: media.mimetype.clone(), file_name: None });
    }
    None
}

async fn adjunto_para_crm(cliente: &Client, mensaje: &InboundMessage) -> Result<Option<AdjuntoEntrante>> {
    let Some(adjunto) = adjunto_de(mensaje) else { return Ok(None) };
    let caption = mensaje.message.get_caption().map(str::to_owned);
    let fetch_error = || Some("El archivo supera el límite de 16 MB de esta línea.".into());
    if adjunto.downloadable.file_length().is_some_and(|size| size > MAX_ARCHIVO_BYTES) {
        return Ok(Some(AdjuntoEntrante {
            kind: adjunto.kind,
            mime_type: adjunto.mime_type,
            file_name: adjunto.file_name,
            caption,
            data_base64: None,
            fetch_error: fetch_error(),
        }));
    }
    let bytes = cliente.download(
        adjunto.downloadable,
        DownloadLimits::new(MAX_ARCHIVO_BYTES + 1024 * 1024, MAX_ARCHIVO_BYTES),
    ).await?;
    if bytes.len() as u64 > MAX_ARCHIVO_BYTES {
        return Ok(Some(AdjuntoEntrante {
            kind: adjunto.kind,
            mime_type: adjunto.mime_type,
            file_name: adjunto.file_name,
            caption,
            data_base64: None,
            fetch_error: fetch_error(),
        }));
    }
    Ok(Some(AdjuntoEntrante {
        kind: adjunto.kind,
        mime_type: adjunto.mime_type,
        file_name: adjunto.file_name,
        caption,
        data_base64: Some(BASE64.encode(bytes)),
        fetch_error: None,
    }))
}

#[async_trait::async_trait]
impl InboundDurabilityHook for EntregarAlCrm {
    async fn on_messages(
        &self,
        cliente: Arc<Client>,
        lote: &[InboundMessage],
    ) -> std::result::Result<(), Box<dyn std::error::Error + Send + Sync>> {
        for mensaje in lote {
            let origen = &mensaje.info.source;
            // Durante la preparación el dispositivo vinculado nunca escribe al
            // CRM ni dispara automatizaciones. Chromium sigue atendiendo.
            if self.observacion {
                self.recibidos.fetch_add(1, Ordering::Relaxed);
                let registro = RegistroObservacion {
                    huella: Sha256::digest(mensaje.info.id.as_str().as_bytes())
                        .iter()
                        .map(|byte| format!("{byte:02x}"))
                        .collect(),
                    tipo: tipo_observado(mensaje),
                    grupo: origen.is_group || origen.chat.is_group(),
                    propio: origen.is_from_me,
                    timestamp: mensaje.info.timestamp.as_secs().try_into().unwrap_or_default(),
                };
                let mut registros = self.auditoria.lock().await;
                if registros.len() >= 2000 { registros.pop_front(); }
                registros.push_back(registro);
                continue;
            }
            if origen.is_from_me
                || origen.is_group
                || origen.chat.is_group()
                || mensaje.info.is_status_stanza
            {
                continue;
            }
            let Some((remote_jid, phone)) = identidad_individual(&cliente, mensaje).await else {
                eprintln!("[whatsapp-rust] entrante individual con identidad no admitida");
                continue;
            };
            let texto = mensaje.message.text_content().map(str::to_owned)
                .filter(|text| !text.trim().is_empty());
            let media = adjunto_para_crm(&cliente, mensaje).await?;
            if (texto.is_none() && media.is_none()) || mensaje.info.id.as_str().is_empty() {
                eprintln!("[whatsapp-rust] entrante sin contenido compatible o sin identificador");
                continue;
            }

            let cuerpo = MensajeEntrante {
                account_id: self.cuenta.clone(),
                remote_jid,
                phone,
                wa_message_id: mensaje.info.id.as_str().to_owned(),
                sender_name: mensaje.info.push_name.to_string(),
                timestamp: mensaje.info.timestamp.as_secs().try_into().unwrap_or_default(),
                text: texto,
                media,
            };
            let respuesta = self
                .cliente
                .post(&self.endpoint)
                .bearer_auth(&self.token)
                .json(&cuerpo)
                .send()
                .await
                .map_err(|_| {
                    eprintln!("[whatsapp-rust] fallo al contactar al CRM");
                    std::io::Error::other("No se pudo contactar al CRM")
                })?;
            if !respuesta.status().is_success() {
                eprintln!("[whatsapp-rust] CRM rechazó entrante: HTTP {}", respuesta.status());
                return Err(std::io::Error::other("El CRM no confirmó el mensaje entrante").into());
            }
            eprintln!("[whatsapp-rust] entrante guardado por el CRM");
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

fn numero_conectado(client: &Client, linea: &str) -> bool {
    client.pn().is_some_and(|pn| {
        pn.to_non_ad_string().strip_suffix("@s.whatsapp.net") == Some(linea)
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
    let mut estado = obtener_estado(&servicio.estado).await;
    if estado.state == "ready" {
        let activa = servicio.sesion.lock().await;
        if !activa.client.as_ref().is_some_and(|cliente|
            cliente.is_session_ready() && numero_conectado(cliente, &servicio.linea)
        ) {
            estado.state = "starting".into();
            estado.phone = None;
            estado.error = Some("WhatsApp está recuperando la conexión.".into());
        }
    }
    (StatusCode::OK, Json(estado)).into_response()
}

async fn observacion_estado(State(servicio): State<Servicio>, headers: HeaderMap) -> impl IntoResponse {
    if !autorizar(&headers, &servicio.token) || !servicio.observacion {
        return (StatusCode::NOT_FOUND, Json(serde_json::json!({"error":"not_found"}))).into_response();
    }
    (StatusCode::OK, Json(serde_json::json!({
        "mensajesObservados": servicio.recibidos.load(Ordering::Relaxed),
        "inicio": servicio.inicio,
        "envioHabilitado": false,
    }))).into_response()
}

async fn observacion_auditoria(State(servicio): State<Servicio>, headers: HeaderMap) -> impl IntoResponse {
    if !autorizar(&headers, &servicio.token) || !servicio.observacion {
        return (StatusCode::NOT_FOUND, Json(serde_json::json!({"error":"not_found"}))).into_response();
    }
    let registros: Vec<_> = servicio.auditoria.lock().await.iter().cloned().collect();
    (StatusCode::OK, Json(registros)).into_response()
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
    let linea = servicio.linea.clone();
    let entrega = EntregarAlCrm {
        cliente: reqwest::Client::builder()
            .timeout(Duration::from_secs(60))
            .build()
            .unwrap_or_default(),
        endpoint: servicio.crm_endpoint.as_str().to_owned(),
        token: servicio.crm_token.as_str().to_owned(),
        cuenta: servicio.cuenta.as_str().to_owned(),
        observacion: servicio.observacion,
        recibidos: servicio.recibidos.clone(),
        auditoria: servicio.auditoria.clone(),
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
                let linea = linea.clone();
                async move {
                    let mut estado = estado.write().await;
                    if numero_conectado(&client, &linea) {
                        estado.state = "ready".into();
                        estado.qr = None;
                        estado.phone = Some(linea.as_str().to_owned());
                        estado.error = None;
                    } else {
                        estado.state = "auth_failure".into();
                        estado.qr = None;
                        estado.phone = None;
                        estado.error = Some("La sesión vinculada no corresponde a la línea autorizada; se detuvo por seguridad.".into());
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

fn jid_destino(recipient: &str) -> Option<whatsapp_rust::Jid> {
    if es_lid(recipient) {
        return recipient.parse().ok();
    }
    if !(7..=15).contains(&recipient.len()) || !recipient.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    format!("{recipient}@s.whatsapp.net").parse().ok()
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
    if servicio.observacion || envio.account_id != *servicio.cuenta
        || envio.text.trim().is_empty()
        || envio.text.chars().count() > 4096
    {
        return (
            StatusCode::UNPROCESSABLE_ENTITY,
            Json(serde_json::json!({"error":"invalid_message"})),
        )
            .into_response();
    }
    let Some(destino) = jid_destino(&envio.recipient) else {
        return (
            StatusCode::UNPROCESSABLE_ENTITY,
            Json(serde_json::json!({"error":"invalid_recipient"})),
        )
            .into_response();
    };
    let client = servicio.sesion.lock().await.client.clone();
    let Some(client) =
        client.filter(|client| client.is_session_ready() && numero_conectado(client, &servicio.linea))
    else {
        return (
            StatusCode::CONFLICT,
            Json(serde_json::json!({"error":"line_not_ready"})),
        )
            .into_response();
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

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct EnvioArchivo {
    account_id: String,
    recipient: String,
    kind: String,
    mime_type: String,
    file_name: Option<String>,
    caption: Option<String>,
    data_base64: String,
}

async fn enviar_archivo(
    State(servicio): State<Servicio>, headers: HeaderMap, Json(envio): Json<EnvioArchivo>,
) -> impl IntoResponse {
    if !autorizar(&headers, &servicio.token) {
        return (StatusCode::UNAUTHORIZED, Json(serde_json::json!({"error":"unauthorized"}))).into_response();
    }
    if servicio.observacion || envio.account_id != *servicio.cuenta
        || envio.data_base64.len() > 4 * ((MAX_ARCHIVO_BYTES as usize + 2) / 3)
        || envio.mime_type.len() > 200 || envio.caption.as_ref().is_some_and(|s| s.chars().count() > 4096)
    {
        return (StatusCode::UNPROCESSABLE_ENTITY, Json(serde_json::json!({"error":"invalid_media"}))).into_response();
    }
    let Ok(bytes) = BASE64.decode(&envio.data_base64) else {
        return (StatusCode::UNPROCESSABLE_ENTITY, Json(serde_json::json!({"error":"invalid_media"}))).into_response();
    };
    if bytes.is_empty() || bytes.len() as u64 > MAX_ARCHIVO_BYTES {
        return (StatusCode::UNPROCESSABLE_ENTITY, Json(serde_json::json!({"error":"invalid_media"}))).into_response();
    }
    let tipo = match envio.kind.as_str() {
        "image" => MediaType::Image, "audio" => MediaType::Audio,
        "video" => MediaType::Video, "document" => MediaType::Document,
        _ => return (StatusCode::UNPROCESSABLE_ENTITY, Json(serde_json::json!({"error":"invalid_media"}))).into_response(),
    };
    let client = servicio.sesion.lock().await.client.clone();
    let Some(client) = client.filter(|client| client.is_session_ready() && numero_conectado(client, &servicio.linea)) else {
        return (StatusCode::CONFLICT, Json(serde_json::json!({"error":"line_not_ready"}))).into_response();
    };
    let Some(destino) = jid_destino(&envio.recipient) else {
        return (StatusCode::UNPROCESSABLE_ENTITY, Json(serde_json::json!({"error":"invalid_recipient"}))).into_response();
    };
    let resultado = tokio::time::timeout(Duration::from_secs(90), async {
        let upload = client.upload(bytes, tipo, Default::default()).await?;
        let mensaje = match envio.kind.as_str() {
            "image" => { let mut o = ImageOptions::default().with_mimetype(envio.mime_type); o.caption = envio.caption; media::image_message(upload, o) },
            "audio" => media::audio_message(upload, AudioOptions::default().with_mimetype(envio.mime_type)),
            "video" => { let mut o = VideoOptions::default().with_mimetype(envio.mime_type); o.caption = envio.caption; media::video_message(upload, o) },
            _ => { let mut o = DocumentOptions::default().with_mimetype(envio.mime_type); o.caption = envio.caption; o.file_name = envio.file_name; media::document_message(upload, o) },
        };
        client.send_message(destino, mensaje).await.map_err(anyhow::Error::from)
    }).await;
    match resultado {
        Ok(Ok(enviado)) => (StatusCode::OK, Json(serde_json::json!({"messageId":enviado.message_id.as_str()}))).into_response(),
        _ => (StatusCode::BAD_GATEWAY, Json(serde_json::json!({"error":"send_unconfirmed"}))).into_response(),
    }
}

fn linea_autorizada(linea: &str, cuenta: &str, observacion: bool) -> bool {
    (linea == LINEA_AUTORIZADA && cuenta == CUENTA_CRM && !observacion)
        || (observacion && (
            (linea == "573152485340" && cuenta == "waweb_0uglu2c231kfoem3gvgz")
            || (linea == "573247708187" && cuenta == "waweb_o65tfyde442l18exdup7")
        ))
}

#[cfg(test)]
mod pruebas {
    use super::linea_autorizada;

    #[test]
    fn las_lineas_existentes_solo_se_permiten_en_observacion() {
        assert!(linea_autorizada("573152485340", "waweb_0uglu2c231kfoem3gvgz", true));
        assert!(linea_autorizada("573247708187", "waweb_o65tfyde442l18exdup7", true));
        assert!(!linea_autorizada("573152485340", "waweb_0uglu2c231kfoem3gvgz", false));
        assert!(!linea_autorizada("573247708187", "waweb_0uglu2c231kfoem3gvgz", true));
    }

    #[test]
    fn el_piloto_conserva_su_configuracion() {
        assert!(linea_autorizada("573247760836", "waweb_rust_pilot", false));
    }
}

pub async fn servir() -> Result<()> {
    let token =
        env::var("WHATSAPP_RUST_API_TOKEN").context("Falta el token interno del servicio")?;
    let crm_endpoint = env::var("WHATSAPP_RUST_CRM_URL").context("Falta la URL interna del CRM")?;
    let crm_token =
        env::var("WHATSAPP_RUST_CRM_TOKEN").context("Falta el token interno del CRM")?;
    let linea = env::var("WHATSAPP_RUST_PHONE").unwrap_or_else(|_| LINEA_AUTORIZADA.into());
    let cuenta = env::var("WHATSAPP_RUST_ACCOUNT_ID").unwrap_or_else(|_| CUENTA_CRM.into());
    let observacion = env::var("WHATSAPP_RUST_OBSERVATION").as_deref() == Ok("on");
    ensure!(
        token.len() >= 32 && crm_token.len() >= 32,
        "Los secretos internos son demasiado cortos"
    );
    ensure!(token != crm_token, "Los secretos internos deben ser distintos");
    ensure!(
        linea_autorizada(&linea, &cuenta, observacion),
        "La combinación de línea y cuenta no está autorizada para esta modalidad"
    );
    fs::create_dir_all(DATOS).context("No se pudo preparar el almacenamiento persistente")?;
    let servicio = Servicio {
        token: Arc::new(token),
        crm_endpoint: Arc::new(crm_endpoint),
        crm_token: Arc::new(crm_token),
        estado: Arc::new(RwLock::new(Estado::nuevo())),
        sesion: Arc::new(Mutex::new(SesionActiva::default())),
        linea: Arc::new(linea),
        cuenta: Arc::new(cuenta),
        observacion,
        inicio: std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)?.as_secs(),
        recibidos: Arc::new(AtomicU64::new(0)),
        auditoria: Arc::new(Mutex::new(VecDeque::new())),
    };
    let app = Router::new()
        .route("/health", get(health))
        .route("/status", get(status))
        .route("/observacion", get(observacion_estado))
        .route("/auditoria", get(observacion_auditoria))
        .route("/connect", post(conectar))
        .route("/stop", post(desconectar))
        .route("/send", post(enviar))
        .route("/send-media", post(enviar_archivo))
        .layer(DefaultBodyLimit::max(24 * 1024 * 1024))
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
