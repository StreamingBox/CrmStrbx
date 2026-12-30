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
    collections::{BTreeMap, HashSet, VecDeque},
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
use whatsapp_rust::upload::UploadResponse;
use whatsapp_rust::waproto::whatsapp as wa;
use whatsapp_rust::{
    InboundDurabilityHook, MessageId, ProfilePictureLookup, ProfilePictureRequest,
    ProfilePictureTarget, ProfilePictureType, SendOptions, SendRequest, client::Client, prelude::*,
    StatusPrivacySetting, StatusSendOptions,
};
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
    extendido: bool,
    envios: Arc<Mutex<VecDeque<String>>>,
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
    extendido: bool,
    envios: Arc<Mutex<VecDeque<String>>>,
    recibidos: Arc<AtomicU64>,
    auditoria: Arc<Mutex<VecDeque<RegistroObservacion>>>,
}

/// Devuelve solo las rutas rechazadas por el esquema del CRM. No registra el
/// texto, teléfono, identificador ni contenido multimedia del cliente.
fn campos_rechazados_crm(body: &serde_json::Value) -> Option<String> {
    let error = body.get("error")?;
    if error.get("code")?.as_str()? != "invalid_body" {
        return None;
    }
    let detalle = error.get("message")?.as_str()?;
    let campos = detalle
        .split("; ")
        .filter_map(|issue| issue.split_once(':').map(|(campo, _)| campo.trim()))
        .filter(|campo| !campo.is_empty())
        .take(12)
        .collect::<Vec<_>>();
    Some(if campos.is_empty() {
        "sin campo identificado".into()
    } else {
        campos.join(", ")
    })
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
    #[serde(skip_serializing_if = "Option::is_none")]
    payload: Option<serde_json::Value>,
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
    #[serde(skip_serializing_if = "Option::is_none")]
    from_me: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    participant: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    historical: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    reply: Option<CitaEntrante>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CitaEntrante {
    id: String,
    participant: Option<String>,
    text: Option<String>,
    from_me: bool,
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

fn contacto_json(contacto: &wa::message::ContactMessage) -> serde_json::Value {
    let nombre = contacto.display_name.as_deref().unwrap_or("Contacto");
    let telefono = contacto.vcard.as_deref().and_then(|v| v.lines().find_map(|line| {
        let (campo, valor) = line.split_once(':')?;
        campo.to_ascii_uppercase().starts_with("TEL").then(|| valor.trim().to_owned())
    }));
    serde_json::json!({"name":{"formatted_name":nombre}, "phones":telefono.into_iter().map(|p| serde_json::json!({"phone":p})).collect::<Vec<_>>()})
}

async fn adjunto_para_crm(cliente: &Client, mensaje: &InboundMessage) -> Result<Option<AdjuntoEntrante>> {
    let base = mensaje.message.get_base_message();
    let estructurado = if let Some(loc) = base.location_message.as_option() {
        match (loc.degrees_latitude, loc.degrees_longitude) {
            (Some(lat), Some(lon)) => Some(("location", serde_json::json!({"latitude":lat,"longitude":lon,"name":loc.name,"address":loc.address}))),
            _ => None,
        }
    } else if let Some(contacto) = base.contact_message.as_option() {
        Some(("contacts", serde_json::json!([contacto_json(contacto)])))
    } else {
        base.contacts_array_message.as_option().map(|lista|
            ("contacts", serde_json::Value::Array(lista.contacts.iter().map(contacto_json).collect())))
    };
    if let Some((kind, payload)) = estructurado {
        return Ok(Some(AdjuntoEntrante { kind, mime_type: None, file_name: None, caption: None,
            data_base64: None, fetch_error: None, payload: Some(payload) }));
    }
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
            payload: None,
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
            payload: None,
        }));
    }
    Ok(Some(AdjuntoEntrante {
        kind: adjunto.kind,
        mime_type: adjunto.mime_type,
        file_name: adjunto.file_name,
        caption,
        data_base64: Some(BASE64.encode(bytes)),
        fetch_error: None,
        payload: None,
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
            if mensaje.info.is_status_stanza { continue; }
            let grupo = origen.is_group || origen.chat.is_group();
            if !self.extendido && (origen.is_from_me || grupo) { continue; }
            let eco_crm = if self.extendido && origen.is_from_me {
                let enviados = self.envios.lock().await;
                enviados.iter().any(|id| id == mensaje.info.id.as_str())
            } else { false };
            let (remote_jid, phone) = if grupo {
                (origen.chat.to_non_ad_string(), None)
            } else if origen.is_from_me {
                let chat = origen.chat.to_non_ad_string();
                let alterno = origen.recipient_alt.as_ref().map(|jid| jid.to_non_ad_string());
                let phone = telefono_de(&chat).or_else(|| alterno.as_deref().and_then(telefono_de));
                (chat, phone)
            } else {
                let Some(identidad) = identidad_individual(&cliente, mensaje).await else {
                    eprintln!("[whatsapp-rust] identidad no admitida");
                    continue;
                };
                identidad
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
                from_me: self.extendido.then_some(origen.is_from_me),
                participant: (self.extendido && grupo && !origen.is_from_me).then(|| origen.sender.to_non_ad_string()),
                historical: eco_crm.then_some(true),
                reply: if self.extendido {
                    mensaje.message.context_info().and_then(|ctx| {
                        let id = ctx.stanza_id.as_ref()?;
                        let participant = ctx.participant.as_ref().filter(|s| s.contains('@')).cloned();
                        let propio = participant.as_deref().is_some_and(|p| {
                            cliente.pn().is_some_and(|jid| jid.to_non_ad_string() == p)
                        });
                        let text = ctx.quoted_message.as_option()
                            .and_then(|m| m.text_content()).map(|s| s.chars().take(4096).collect());
                        Some(CitaEntrante { id: id.clone(), participant, text, from_me: propio })
                    })
                } else { None },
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
                let status = respuesta.status();
                if status == reqwest::StatusCode::UNPROCESSABLE_ENTITY {
                    let campos = respuesta
                        .json::<serde_json::Value>()
                        .await
                        .ok()
                        .and_then(|body| campos_rechazados_crm(&body))
                        .unwrap_or_else(|| "respuesta no identificada".into());
                    eprintln!(
                        "[whatsapp-rust] CRM rechazó entrante: HTTP {status}; campos inválidos={campos}"
                    );
                } else {
                    eprintln!("[whatsapp-rust] CRM rechazó entrante: HTTP {status}");
                }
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

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ConsultaFotoPerfil {
    #[serde(rename = "remoteJid")]
    remote_jid: String,
}

#[derive(Serialize)]
struct ResultadoFotoPerfil {
    url: Option<String>,
}

fn jid_para_foto(value: &str) -> Option<Jid> {
    let valido = value
        .strip_suffix("@s.whatsapp.net")
        .is_some_and(|id| (7..=15).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_digit()))
        || value
            .strip_suffix("@lid")
            .is_some_and(|id| (1..=30).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_digit()));
    valido.then(|| value.parse::<Jid>().ok()).flatten()
}

async fn foto_perfil(
    State(servicio): State<Servicio>,
    headers: HeaderMap,
    Json(consulta): Json<ConsultaFotoPerfil>,
) -> impl IntoResponse {
    if !autorizar(&headers, &servicio.token) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(ResultadoFotoPerfil { url: None }),
        )
            .into_response();
    }
    let Some(jid) = jid_para_foto(&consulta.remote_jid) else {
        return (
            StatusCode::BAD_REQUEST,
            Json(ResultadoFotoPerfil { url: None }),
        )
            .into_response();
    };
    let client = servicio.sesion.lock().await.client.clone();
    let Some(client) = client.filter(|client| client.is_session_ready()) else {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(ResultadoFotoPerfil { url: None }),
        )
            .into_response();
    };
    let resultado = client
        .pictures()
        .lookup(
            ProfilePictureRequest::new(
                ProfilePictureTarget::Contact(&jid),
                ProfilePictureType::Preview,
            )
            .timeout(Some(Duration::from_secs(8))),
        )
        .await;
    match resultado {
        Ok(ProfilePictureLookup::Found(picture)) => (
            StatusCode::OK,
            Json(ResultadoFotoPerfil {
                url: Some(picture.url),
            }),
        )
            .into_response(),
        Ok(_) => (StatusCode::OK, Json(ResultadoFotoPerfil { url: None })).into_response(),
        Err(_) => (
            StatusCode::BAD_GATEWAY,
            Json(ResultadoFotoPerfil { url: None }),
        )
            .into_response(),
    }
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
        extendido: servicio.extendido,
        envios: servicio.envios.clone(),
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
    #[serde(rename = "messageId")]
    message_id: Option<String>,
    structured: Option<Estructurado>,
    quote: Option<CitaSalida>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct CitaSalida {
    id: String,
    participant: Option<String>,
    from_me: bool,
    text: Option<String>,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
enum Estructurado {
    Location { latitude: f64, longitude: f64, name: Option<String>, address: Option<String> },
    Contact { name: String, phone: String },
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct MensajeLeido {
    remote_jid: String,
    id: String,
    participant: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct MarcarLeido {
    account_id: String,
    remote_jid: String,
    messages: Vec<MensajeLeido>,
}

fn id_lectura_valido(id: &str) -> bool {
    (1..=128).contains(&id.len())
        && id.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
}

async fn marcar_leido(
    State(servicio): State<Servicio>,
    headers: HeaderMap,
    Json(lectura): Json<MarcarLeido>,
) -> impl IntoResponse {
    if !autorizar(&headers, &servicio.token) {
        return (StatusCode::UNAUTHORIZED, Json(serde_json::json!({"error":"unauthorized"}))).into_response();
    }
    if servicio.observacion || lectura.account_id != *servicio.cuenta || lectura.messages.len() > 500
        || lectura.messages.iter().any(|mensaje| !id_lectura_valido(&mensaje.id))
    {
        return (StatusCode::UNPROCESSABLE_ENTITY, Json(serde_json::json!({"error":"invalid_read"}))).into_response();
    }
    let Some(chat) = jid_destino(&lectura.remote_jid) else {
        return (StatusCode::UNPROCESSABLE_ENTITY, Json(serde_json::json!({"error":"invalid_target"}))).into_response();
    };
    let mut recibos: BTreeMap<(String, Option<String>), Vec<String>> = BTreeMap::new();
    for mensaje in lectura.messages {
        let Some(jid) = jid_destino(&mensaje.remote_jid) else {
            return (StatusCode::UNPROCESSABLE_ENTITY, Json(serde_json::json!({"error":"invalid_target"}))).into_response();
        };
        if jid.to_string() != chat.to_string() {
            return (StatusCode::UNPROCESSABLE_ENTITY, Json(serde_json::json!({"error":"invalid_target"}))).into_response();
        }
        let participante = match mensaje.participant {
            Some(participante) => match jid_destino(&participante) {
                Some(participante) if jid.is_group() => Some(participante.to_string()),
                _ => return (StatusCode::UNPROCESSABLE_ENTITY, Json(serde_json::json!({"error":"invalid_target"}))).into_response(),
            },
            None => None,
        };
        recibos.entry((jid.to_string(), participante)).or_default().push(mensaje.id);
    }
    let client = servicio.sesion.lock().await.client.clone();
    let Some(client) = client.filter(|client| client.is_session_ready() && numero_conectado(client, &servicio.linea)) else {
        return (StatusCode::CONFLICT, Json(serde_json::json!({"error":"line_not_ready"}))).into_response();
    };
    let resultado = tokio::time::timeout(Duration::from_secs(30), async {
        for ((chat_id, participante_id), ids) in recibos {
            let jid = jid_destino(&chat_id).context("JID de lectura inválido")?;
            let participante = match participante_id.as_deref() {
                Some(value) => Some(jid_destino(value).context("Participante de lectura inválido")?),
                None => None,
            };
            let ids: Vec<&str> = ids.iter().map(String::as_str).collect();
            client.mark_as_read(&jid, participante.as_ref(), &ids).await?;
        }
        client.chat_actions().mark_chat_as_read(&chat, true, None).await?;
        Ok::<(), anyhow::Error>(())
    }).await;
    match resultado {
        Ok(Ok(())) => (StatusCode::OK, Json(serde_json::json!({"ok":true}))).into_response(),
        _ => (StatusCode::BAD_GATEWAY, Json(serde_json::json!({"error":"read_unconfirmed"}))).into_response(),
    }
}

fn mensaje_estructurado(dato: Estructurado) -> Option<wa::Message> {
    use whatsapp_rust::protobuf::MessageField;
    let mut mensaje = wa::Message::default();
    match dato {
        Estructurado::Location { latitude, longitude, name, address } => {
            if !(-90.0..=90.0).contains(&latitude) || !(-180.0..=180.0).contains(&longitude) { return None; }
            let mut loc = wa::message::LocationMessage::default();
            loc.degrees_latitude = Some(latitude); loc.degrees_longitude = Some(longitude);
            loc.name = name; loc.address = address;
            mensaje.location_message = MessageField::some(loc);
        }
        Estructurado::Contact { name, phone } => {
            let numero: String = phone.chars().filter(|c| c.is_ascii_digit()).collect();
            if !(7..=15).contains(&numero.len()) || name.is_empty() || name.chars().count() > 200 ||
                name.contains(['\r', '\n', ';']) { return None; }
            let mut contacto = wa::message::ContactMessage::default();
            contacto.display_name = Some(name.clone());
            contacto.vcard = Some(format!("BEGIN:VCARD\nVERSION:3.0\nFN:{name}\nTEL;TYPE=CELL:+{numero}\nEND:VCARD"));
            mensaje.contact_message = MessageField::some(contacto);
        }
    }
    Some(mensaje)
}

fn jid_destino(recipient: &str) -> Option<whatsapp_rust::Jid> {
    if let Some(numero) = recipient.strip_suffix("@c.us") {
        return jid_destino(numero);
    }
    if let Some(grupo) = recipient.strip_suffix("@g.us") {
        if (5..=40).contains(&grupo.len()) && grupo.bytes().all(|b| b.is_ascii_digit() || b == b'-') {
            return recipient.parse().ok();
        }
        return None;
    }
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
        || (envio.structured.is_none() && envio.text.trim().is_empty())
        || (envio.structured.is_some() && (!servicio.extendido || !envio.text.is_empty()))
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
    let opciones = match opciones_envio(&servicio, envio.message_id.as_deref()).await {
        Ok(opciones) => opciones,
        Err(()) => return (StatusCode::UNPROCESSABLE_ENTITY, Json(serde_json::json!({"error":"invalid_id"}))).into_response(),
    };
    let mensaje = if let Some(dato) = envio.structured {
        let Some(mensaje) = mensaje_estructurado(dato) else {
            return (StatusCode::UNPROCESSABLE_ENTITY, Json(serde_json::json!({"error":"invalid_message"}))).into_response();
        };
        mensaje
    } else if let Some(cita) = envio.quote {
        if !servicio.extendido || cita.id.is_empty() || cita.id.len() > 128 ||
            !cita.id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') {
            return (StatusCode::UNPROCESSABLE_ENTITY, Json(serde_json::json!({"error":"invalid_quote"}))).into_response();
        }
        let autor = if cita.from_me {
            client.pn().map(|jid| jid.to_non_ad_string())
        } else {
            cita.participant.map(|p| p.replace("@c.us", "@s.whatsapp.net"))
                .or_else(|| (!destino.is_group()).then(|| destino.to_non_ad_string()))
        };
        let Some(autor) = autor else {
            return (StatusCode::UNPROCESSABLE_ENTITY, Json(serde_json::json!({"error":"invalid_quote"}))).into_response();
        };
        let original = wa::Message::text(cita.text.unwrap_or_else(|| "[archivo]".into()));
        let contexto = whatsapp_rust::proto_helpers::build_quote_context(cita.id, autor, &original);
        wa::Message::text_with_context(envio.text, contexto)
    } else { wa::Message::text(envio.text) };
    let solicitud = SendRequest::new(&destino, mensaje).with_options(opciones);
    let resultado = tokio::time::timeout(Duration::from_secs(25), client.send(solicitud)).await;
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
    message_id: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct EnvioEstado {
    account_id: String,
    kind: String,
    text: Option<String>,
    background_argb: Option<u32>,
    mime_type: Option<String>,
    caption: Option<String>,
    data_base64: Option<String>,
    thumbnail_base64: Option<String>,
    duration_seconds: Option<u32>,
    candidate_recipients: Vec<String>,
}

fn jid_estado(valor: &str) -> Option<whatsapp_rust::Jid> {
    let jid = valor.parse::<whatsapp_rust::Jid>().ok()?;
    (jid.is_pn() || jid.is_lid()).then(|| jid.to_non_ad())
}

fn destinatarios_estado(
    audiencia: &wa::sync_action_value::StatusPrivacyAction,
    candidatos: &[String],
) -> Result<(Vec<whatsapp_rust::Jid>, StatusPrivacySetting), &'static str> {
    use wa::sync_action_value::status_privacy_action::StatusDistributionMode as Mode;

    let modo = audiencia
        .mode
        .ok_or("status_audience_unknown")?
        .as_known()
        .ok_or("status_audience_unsupported")?;
    let candidatos: HashSet<String> = candidatos
        .iter()
        .filter_map(|valor| jid_destino(valor).map(|jid| jid.to_non_ad().to_string()))
        .collect();
    let (lista, privacidad): (Vec<String>, StatusPrivacySetting) = match modo {
        Mode::CONTACTS => (
            candidatos.into_iter().collect(),
            StatusPrivacySetting::Contacts,
        ),
        Mode::ALLOW_LIST => (
            audiencia.user_jid.clone(),
            StatusPrivacySetting::AllowList,
        ),
        Mode::DENY_LIST => {
            let excluidos: HashSet<String> = audiencia
                .user_jid
                .iter()
                .filter_map(|valor| jid_estado(valor).map(|jid| jid.to_string()))
                .collect();
            (
                candidatos.into_iter().filter(|jid| !excluidos.contains(jid)).collect(),
                StatusPrivacySetting::DenyList,
            )
        }
        Mode::CUSTOM_LIST => {
            let seleccionados: Vec<String> = audiencia
                .custom_lists
                .iter()
                .filter(|lista| lista.is_selected == Some(true))
                .flat_map(|lista| lista.user_jid.iter().cloned())
                .collect();
            if seleccionados.is_empty() {
                return Err("status_audience_empty");
            }
            (seleccionados, StatusPrivacySetting::AllowList)
        }
        Mode::CLOSE_FRIENDS => return Err("status_audience_unsupported"),
        _ => return Err("status_audience_unsupported"),
    };

    let mut unicos = HashSet::new();
    let destinatarios: Vec<_> = lista
        .iter()
        .filter_map(|valor| jid_estado(valor))
        .filter(|jid| unicos.insert(jid.to_string()))
        .collect();
    if destinatarios.is_empty() {
        return Err("status_audience_empty");
    }
    if destinatarios.len() > 10_000 {
        return Err("status_audience_too_large");
    }
    Ok((destinatarios, privacidad))
}

async fn publicar_estado(
    State(servicio): State<Servicio>,
    headers: HeaderMap,
    Json(envio): Json<EnvioEstado>,
) -> impl IntoResponse {
    if !autorizar(&headers, &servicio.token) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({"error":"unauthorized"})),
        )
            .into_response();
    }
    if servicio.observacion || envio.account_id != *servicio.cuenta
        || envio.candidate_recipients.len() > 10_000
        || envio.caption.as_ref().is_some_and(|texto| texto.chars().count() > 700)
    {
        return (
            StatusCode::UNPROCESSABLE_ENTITY,
            Json(serde_json::json!({"error":"invalid_status"})),
        )
            .into_response();
    }
    let client = servicio.sesion.lock().await.client.clone();
    let Some(client) = client.filter(|client| {
        client.is_session_ready() && numero_conectado(client, &servicio.linea)
    }) else {
        return (
            StatusCode::CONFLICT,
            Json(serde_json::json!({"error":"line_not_ready"})),
        )
            .into_response();
    };
    let Some(audiencia) = client.status().audience() else {
        return (
            StatusCode::CONFLICT,
            Json(serde_json::json!({"error":"status_audience_unknown"})),
        )
            .into_response();
    };
    let (destinatarios, privacidad) =
        match destinatarios_estado(&audiencia, &envio.candidate_recipients) {
            Ok(valor) => valor,
            Err(error) => {
                let status = if error == "status_audience_too_large" {
                    StatusCode::PAYLOAD_TOO_LARGE
                } else {
                    StatusCode::CONFLICT
                };
                return (status, Json(serde_json::json!({"error":error}))).into_response();
            }
        };
    let opciones = StatusSendOptions::default().with_privacy(privacidad);
    let fondo = envio.background_argb.unwrap_or(0xFF1E6E4F);
    let resultado = tokio::time::timeout(Duration::from_secs(90), async {
        match envio.kind.as_str() {
            "text" => {
                let texto = envio.text.as_deref().map(str::trim).unwrap_or("");
                if texto.is_empty() || texto.chars().count() > 700 {
                    anyhow::bail!("invalid_status_text");
                }
                client.status().send_text(
                    texto,
                    fondo,
                    wa::message::extended_text_message::FontType::SYSTEM,
                    &destinatarios,
                    opciones,
                )
                .await
                .map_err(anyhow::Error::from)
            }
            "image" | "video" => {
                let Some(tipo) = envio.mime_type.as_deref() else {
                    anyhow::bail!("invalid_status_media")
                };
                let Some(data) = envio.data_base64.as_deref() else {
                    anyhow::bail!("invalid_status_media")
                };
                let Some(thumbnail) = envio.thumbnail_base64.as_deref() else {
                    anyhow::bail!("invalid_status_media")
                };
                let bytes = BASE64
                    .decode(data)
                    .map_err(|_| anyhow::anyhow!("invalid_status_media"))?;
                let miniatura = BASE64
                    .decode(thumbnail)
                    .map_err(|_| anyhow::anyhow!("invalid_status_media"))?;
                if bytes.is_empty()
                    || bytes.len() as u64 > MAX_ARCHIVO_BYTES
                    || miniatura.is_empty()
                    || miniatura.len() > 256 * 1024
                {
                    anyhow::bail!("invalid_status_media");
                }
                match envio.kind.as_str() {
                    "image" if tipo == "image/jpeg" => {
                        let upload = client
                            .upload(bytes, MediaType::Image, Default::default())
                            .await?;
                        client
                            .status()
                            .send_image(
                                upload,
                                miniatura,
                                envio.caption.as_deref(),
                                &destinatarios,
                                opciones,
                            )
                            .await
                            .map_err(anyhow::Error::from)
                    }
                    "video"
                        if (tipo == "video/mp4" || tipo == "video/3gpp")
                            && envio
                                .duration_seconds
                                .is_some_and(|segundos| (1..=90).contains(&segundos)) =>
                    {
                        let upload = client
                            .upload(bytes, MediaType::Video, Default::default())
                            .await?;
                        client
                            .status()
                            .send_video(
                                upload,
                                miniatura,
                                envio.duration_seconds.unwrap_or_default(),
                                envio.caption.as_deref(),
                                &destinatarios,
                                opciones,
                            )
                            .await
                            .map_err(anyhow::Error::from)
                    }
                    _ => anyhow::bail!("invalid_status_media"),
                }
            }
            _ => anyhow::bail!("invalid_status_kind"),
        }
    })
    .await;
    match resultado {
        Ok(Ok(enviado)) => (
            StatusCode::OK,
            Json(serde_json::json!({
                "messageId": enviado.message_id.as_str(),
                "recipientsCount": destinatarios.len()
            })),
        )
            .into_response(),
        Ok(Err(error)) if error.to_string().starts_with("invalid_status") => {
            (
                StatusCode::UNPROCESSABLE_ENTITY,
                Json(serde_json::json!({"error":"invalid_status"})),
            )
                .into_response()
        }
        _ => (
            StatusCode::BAD_GATEWAY,
            Json(serde_json::json!({"error":"status_send_unconfirmed"})),
        )
            .into_response(),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Reaccion {
    account_id: String,
    remote_jid: String,
    message_id: String,
    from_me: bool,
    participant: Option<String>,
    emoji: String,
}

fn id_reaccion_valido(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 128
        && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}

fn clave_reaccion(
    chat: &whatsapp_rust::Jid,
    message_id: &str,
    from_me: bool,
    participant: Option<&whatsapp_rust::Jid>,
) -> Option<wa::MessageKey> {
    if !id_reaccion_valido(message_id) || (chat.is_group() && participant.is_none()) {
        return None;
    }
    let mut key = wa::MessageKey::default();
    key.remote_jid = Some(chat.to_string());
    key.from_me = Some(from_me);
    key.id = Some(message_id.to_owned());
    key.participant = if chat.is_group() {
        Some(participant?.to_string())
    } else {
        None
    };
    Some(key)
}

async fn reaccionar(
    State(servicio): State<Servicio>,
    headers: HeaderMap,
    Json(reaccion): Json<Reaccion>,
) -> impl IntoResponse {
    if !autorizar(&headers, &servicio.token) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({"error":"unauthorized"})),
        )
            .into_response();
    }
    if servicio.observacion || reaccion.account_id != *servicio.cuenta
        || reaccion.emoji.chars().count() > 16 || !id_reaccion_valido(&reaccion.message_id)
    {
        return (
            StatusCode::UNPROCESSABLE_ENTITY,
            Json(serde_json::json!({"error":"invalid_reaction"})),
        )
            .into_response();
    }
    let Some(chat) = jid_destino(&reaccion.remote_jid) else {
        return (
            StatusCode::UNPROCESSABLE_ENTITY,
            Json(serde_json::json!({"error":"invalid_target"})),
        )
            .into_response();
    };
    if chat.is_group() && !servicio.extendido {
        return (
            StatusCode::UNPROCESSABLE_ENTITY,
            Json(serde_json::json!({"error":"unsupported_chat"})),
        )
            .into_response();
    }
    let client = servicio.sesion.lock().await.client.clone();
    let Some(client) = client
        .filter(|client| client.is_session_ready() && numero_conectado(client, &servicio.linea))
    else {
        return (
            StatusCode::CONFLICT,
            Json(serde_json::json!({"error":"line_not_ready"})),
        )
            .into_response();
    };
    let participant = if chat.is_group() {
        if let Some(participant) = reaccion.participant.as_deref() {
            let Some(participant) = jid_destino(participant) else {
                return (
                    StatusCode::UNPROCESSABLE_ENTITY,
                    Json(serde_json::json!({"error":"invalid_target"})),
                )
                    .into_response();
            };
            Some(participant)
        } else if reaccion.from_me {
            client.pn()
        } else {
            None
        }
    } else {
        None
    };
    let Some(key) = clave_reaccion(&chat, &reaccion.message_id, reaccion.from_me, participant.as_ref()) else {
        return (
            StatusCode::UNPROCESSABLE_ENTITY,
            Json(serde_json::json!({"error":"invalid_target"})),
        )
            .into_response();
    };
    match tokio::time::timeout(
        Duration::from_secs(25),
        client.send_reaction_raw(chat, key, &reaccion.emoji),
    )
    .await
    {
        Ok(Ok(_)) => (StatusCode::OK, Json(serde_json::json!({"ok":true}))).into_response(),
        _ => (
            StatusCode::BAD_GATEWAY,
            Json(serde_json::json!({"error":"reaction_unconfirmed"})),
        )
            .into_response(),
    }
}

fn mensaje_sticker(upload: UploadResponse, mime_type: String, animated: bool) -> wa::Message {
    let mut mensaje = wa::Message::default();
    mensaje.sticker_message = whatsapp_rust::protobuf::MessageField::some({
        let mut sticker = wa::message::StickerMessage::default();
        sticker.url = Some(upload.url);
        sticker.direct_path = Some(upload.direct_path);
        sticker.media_key = Some(upload.media_key.to_vec());
        sticker.file_sha256 = Some(upload.file_sha256.to_vec());
        sticker.file_enc_sha256 = Some(upload.file_enc_sha256.to_vec());
        sticker.file_length = Some(upload.file_length);
        sticker.media_key_timestamp = Some(upload.media_key_timestamp);
        sticker.mimetype = Some(mime_type);
        sticker.width = Some(512);
        sticker.height = Some(512);
        sticker.is_animated = Some(animated);
        sticker
    });
    mensaje
}

fn validar_sticker(mime_type: &str, bytes: &[u8]) -> Option<bool> {
    if mime_type != "image/webp" || bytes.len() < 12
        || &bytes[0..4] != b"RIFF" || &bytes[8..12] != b"WEBP"
    {
        return None;
    }
    let animated = whatsapp_rust::webp::is_animated(bytes);
    let maximo = if animated { 500 * 1024 } else { 100 * 1024 };
    (bytes.len() <= maximo).then_some(animated)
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
    let es_sticker = envio.kind == "sticker";
    let sticker_animado = if es_sticker {
        match validar_sticker(&envio.mime_type, &bytes) {
            Some(animated) => animated,
            None => {
            return (StatusCode::UNPROCESSABLE_ENTITY, Json(serde_json::json!({"error":"invalid_media"}))).into_response();
        }
        }
    } else { false };
    let tipo = match envio.kind.as_str() {
        "image" => MediaType::Image, "audio" => MediaType::Audio,
        "video" => MediaType::Video, "document" => MediaType::Document,
        "sticker" if envio.caption.is_none() && envio.mime_type == "image/webp" => MediaType::Sticker,
        _ => return (StatusCode::UNPROCESSABLE_ENTITY, Json(serde_json::json!({"error":"invalid_media"}))).into_response(),
    };
    let client = servicio.sesion.lock().await.client.clone();
    let Some(client) = client.filter(|client| client.is_session_ready() && numero_conectado(client, &servicio.linea)) else {
        return (StatusCode::CONFLICT, Json(serde_json::json!({"error":"line_not_ready"}))).into_response();
    };
    let Some(destino) = jid_destino(&envio.recipient) else {
        return (StatusCode::UNPROCESSABLE_ENTITY, Json(serde_json::json!({"error":"invalid_recipient"}))).into_response();
    };
    let opciones = match opciones_envio(&servicio, envio.message_id.as_deref()).await {
        Ok(opciones) => opciones,
        Err(()) => return (StatusCode::UNPROCESSABLE_ENTITY, Json(serde_json::json!({"error":"invalid_id"}))).into_response(),
    };
    let resultado = tokio::time::timeout(Duration::from_secs(90), async {
        let upload = client.upload(bytes, tipo, Default::default()).await?;
        let mensaje = match envio.kind.as_str() {
            "image" => { let mut o = ImageOptions::default().with_mimetype(envio.mime_type); o.caption = envio.caption; media::image_message(upload, o) },
            "audio" => media::audio_message(upload, AudioOptions::default().with_mimetype(envio.mime_type)),
            "video" => { let mut o = VideoOptions::default().with_mimetype(envio.mime_type); o.caption = envio.caption; media::video_message(upload, o) },
            "sticker" => mensaje_sticker(upload, envio.mime_type, sticker_animado),
            _ => { let mut o = DocumentOptions::default().with_mimetype(envio.mime_type); o.caption = envio.caption; o.file_name = envio.file_name; media::document_message(upload, o) },
        };
        client.send(SendRequest::new(&destino, mensaje).with_options(opciones)).await.map_err(anyhow::Error::from)
    }).await;
    match resultado {
        Ok(Ok(enviado)) => (StatusCode::OK, Json(serde_json::json!({"messageId":enviado.message_id.as_str()}))).into_response(),
        _ => (StatusCode::BAD_GATEWAY, Json(serde_json::json!({"error":"send_unconfirmed"}))).into_response(),
    }
}

async fn opciones_envio(servicio: &Servicio, id: Option<&str>) -> Result<SendOptions, ()> {
    let Some(id) = id else { return Ok(SendOptions::default()) };
    if !servicio.extendido || id.len() != 20 || !id.bytes().all(|b| b.is_ascii_hexdigit()) { return Err(()); }
    let message_id = MessageId::new(id).map_err(|_| ())?;
    let mut enviados = servicio.envios.lock().await;
    if enviados.len() >= 4096 { enviados.pop_front(); }
    enviados.push_back(id.to_owned());
    Ok(SendOptions::default().with_message_id(message_id))
}

fn linea_autorizada(linea: &str, cuenta: &str, observacion: bool) -> bool {
    (linea == LINEA_AUTORIZADA && cuenta == CUENTA_CRM && !observacion)
        || ((observacion || env::var("WHATSAPP_RUST_MIGRATED").as_deref() == Ok("on")) && (
            (linea == "573152485340" && cuenta == "waweb_0uglu2c231kfoem3gvgz")
            || (linea == "573247708187" && cuenta == "waweb_o65tfyde442l18exdup7")
        ))
}

fn servicio_completo(observacion: bool) -> bool {
    !observacion
}

#[cfg(test)]
mod pruebas {
    use super::{
        campos_rechazados_crm, clave_reaccion, id_lectura_valido, id_reaccion_valido,
        jid_destino, linea_autorizada, servicio_completo, validar_sticker,
    };

    #[test]
    fn diagnostico_de_ingesta_solo_muestra_rutas_y_no_valores() {
        let body = serde_json::json!({
            "error": {
                "code": "invalid_body",
                "message": "remoteJid: inválido; reply.id: dato privado"
            }
        });
        assert_eq!(
            campos_rechazados_crm(&body).as_deref(),
            Some("remoteJid, reply.id")
        );
        assert!(campos_rechazados_crm(&serde_json::json!({
            "error": { "code": "inbound_unavailable", "message": "detalle" }
        })).is_none());
    }

    #[test]
    fn las_lineas_existentes_solo_se_permiten_en_observacion() {
        assert!(linea_autorizada("573152485340", "waweb_0uglu2c231kfoem3gvgz", true));
        assert!(linea_autorizada("573247708187", "waweb_o65tfyde442l18exdup7", true));
        assert!(!linea_autorizada("573152485340", "waweb_0uglu2c231kfoem3gvgz", false));
        assert!(!linea_autorizada("573247708187", "waweb_0uglu2c231kfoem3gvgz", true));
    }

    #[test]
    fn valida_webp_estatico_y_rechaza_tipo_o_cabecera_incorrectos() {
        let mut webp = b"RIFF\x04\0\0\0WEBP".to_vec();
        assert_eq!(validar_sticker("image/webp", &webp), Some(false));
        assert_eq!(validar_sticker("image/png", &webp), None);
        webp[8..12].copy_from_slice(b"PNG ");
        assert_eq!(validar_sticker("image/webp", &webp), None);
    }

    #[test]
    fn aplica_limites_de_sticker_estatico_y_animado() {
        let mut webp = b"RIFF\x04\0\0\0WEBP".to_vec();
        webp.resize(100 * 1024 + 1, 0);
        assert_eq!(validar_sticker("image/webp", &webp), None);

        webp.truncate(12);
        webp.extend_from_slice(b"VP8X\x0a\0\0\0\x02\0\0\0\0\0\0\0\0\0");
        webp.resize(500 * 1024, 0);
        assert_eq!(validar_sticker("image/webp", &webp), Some(true));
        webp.push(0);
        assert_eq!(validar_sticker("image/webp", &webp), None);
    }

    #[test]
    fn la_linea_asignada_conserva_su_identidad_estable() {
        assert!(linea_autorizada("573247760836", "waweb_rust_pilot", false));
    }

    #[test]
    fn la_linea_conectada_al_crm_usa_el_flujo_completo() {
        assert!(servicio_completo(false));
        assert!(!servicio_completo(true));
    }

    #[test]
    fn valida_la_clave_de_reaccion_y_exige_autor_en_grupos() {
        let grupo = "120363012345@g.us".parse::<whatsapp_rust::Jid>().unwrap();
        let participante = "573009876543@s.whatsapp.net".parse::<whatsapp_rust::Jid>().unwrap();
        assert!(!id_reaccion_valido(""));
        assert!(id_reaccion_valido("ABC123-1"));
        assert!(clave_reaccion(&grupo, "ABC123", false, None).is_none());
        let clave = clave_reaccion(&grupo, "ABC123", false, Some(&participante)).unwrap();
        assert_eq!(clave.remote_jid.as_deref(), Some("120363012345@g.us"));
        assert_eq!(clave.participant.as_deref(), Some("573009876543@s.whatsapp.net"));
        assert_eq!(clave.from_me, Some(false));
    }

    #[test]
    fn omite_participante_para_reacciones_en_chat_individual() {
        let chat = "573001234567@s.whatsapp.net".parse::<whatsapp_rust::Jid>().unwrap();
        let clave = clave_reaccion(&chat, "ABC123", true, None).unwrap();
        assert_eq!(clave.from_me, Some(true));
        assert!(clave.participant.is_none());
    }

    #[test]
    fn valida_ids_y_chat_para_recibos_de_lectura() {
        let chat = jid_destino("573001234567").unwrap();
        let mismo_chat = jid_destino("573001234567@c.us").unwrap();
        let otro_chat = jid_destino("573009876543").unwrap();
        assert!(id_lectura_valido("ABC123-1"));
        assert!(!id_lectura_valido(""));
        assert!(!id_lectura_valido("id_con_guion_bajo"));
        assert_eq!(chat.to_string(), mismo_chat.to_string());
        assert_ne!(chat.to_string(), otro_chat.to_string());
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
        cuenta: Arc::new(cuenta.clone()),
        observacion,
        extendido: servicio_completo(observacion),
        envios: Arc::new(Mutex::new(VecDeque::new())),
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
        .route("/send-status", post(publicar_estado))
        .route("/react", post(reaccionar))
        .route("/mark-read", post(marcar_leido))
        .route("/profile-picture", post(foto_perfil))
        .layer(DefaultBodyLimit::max(24 * 1024 * 1024))
        .with_state(servicio.clone());
    let listener = TcpListener::bind("0.0.0.0:8080").await?;
    if env::var("WHATSAPP_RUST_AUTOSTART").as_deref() == Ok("on") {
        let mut headers = HeaderMap::new();
        headers.insert(AUTHORIZATION, format!("Bearer {}", servicio.token).parse()?);
        let _ = conectar(State(servicio), headers).await;
    }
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
