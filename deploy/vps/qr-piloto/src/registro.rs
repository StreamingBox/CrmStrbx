use anyhow::{Context, Result, ensure};
use rusqlite::{Connection, params};
use sha2::{Digest, Sha256};
use std::{path::Path, sync::Mutex, time::Duration};

const INTERVALO_ENVIO: i64 = 60;
const MAX_ENVIOS_DIARIOS: i64 = 6;

pub(crate) struct Registro(Mutex<Connection>);

pub(crate) struct Evento {
    huella: [u8; 32],
    propio: bool,
    ensayo: bool,
}

impl Evento {
    pub(crate) fn nuevo(chat: &str, autor: &str, id: &str, propio: bool, ensayo: bool) -> Self {
        let mut sha = Sha256::new();
        for campo in [chat, autor, id] {
            sha.update((campo.len() as u64).to_be_bytes());
            sha.update(campo);
        }
        Self {
            huella: sha.finalize().into(),
            propio,
            ensayo,
        }
    }
}

impl Registro {
    pub(crate) fn abrir(path: &Path, clave: &str) -> Result<Self> {
        let conexion = Connection::open(path)?;
        conexion.pragma_update(None, "key", clave)?;
        let cifrador: String = conexion.pragma_query_value(None, "cipher_version", |r| r.get(0))?;
        ensure!(!cifrador.is_empty(), "El registro requiere SQLCipher");
        conexion.query_row("SELECT count(*) FROM sqlite_master", [], |row| {
            row.get::<_, i64>(0)
        })?;
        conexion.busy_timeout(Duration::from_secs(3))?;
        conexion.execute_batch(
            "PRAGMA synchronous = FULL;
             CREATE TABLE IF NOT EXISTS evento (
               huella BLOB PRIMARY KEY,
               propio INTEGER NOT NULL,
               ensayo INTEGER NOT NULL
             ) WITHOUT ROWID;
             CREATE TABLE IF NOT EXISTS salida (
               id INTEGER PRIMARY KEY,
               instante INTEGER NOT NULL,
               resultado TEXT NOT NULL
             );",
        )?;
        Ok(Self(Mutex::new(conexion)))
    }

    fn conexion(&self) -> Result<std::sync::MutexGuard<'_, Connection>> {
        self.0.lock().ok().context("Registro bloqueado")
    }

    pub(crate) fn guardar(&self, eventos: &[Evento]) -> Result<()> {
        let mut conexion = self.conexion()?;
        let tx = conexion.transaction()?;
        for evento in eventos {
            tx.execute(
                "INSERT INTO evento VALUES (?1, ?2, ?3) ON CONFLICT(huella) DO NOTHING",
                params![evento.huella, evento.propio, evento.ensayo],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    pub(crate) fn resumen(&self) -> Result<(i64, i64, i64, i64)> {
        let conexion = self.conexion()?;
        let (recibidos, propios, ensayo) = conexion.query_row(
            "SELECT count(*) - coalesce(sum(propio), 0), coalesce(sum(propio), 0),
                     coalesce(sum(ensayo AND NOT propio), 0) FROM evento",
            [],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?;
        let inciertos = conexion.query_row(
            "SELECT count(*) FROM salida WHERE resultado = 'incierto'",
            [],
            |r| r.get(0),
        )?;
        Ok((recibidos, propios, ensayo, inciertos))
    }

    pub(crate) fn reservar_envio(&self, ahora: i64) -> Result<Option<i64>> {
        let mut conexion = self.conexion()?;
        let tx = conexion.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        let reciente: Option<i64> =
            tx.query_row("SELECT max(instante) FROM salida", [], |r| r.get(0))?;
        let diarios: i64 = tx.query_row(
            "SELECT count(*) FROM salida WHERE instante > ?1",
            [ahora - 86_400],
            |r| r.get(0),
        )?;
        if reciente.is_some_and(|t| ahora.saturating_sub(t) < INTERVALO_ENVIO)
            || diarios >= MAX_ENVIOS_DIARIOS
        {
            return Ok(None);
        }
        tx.execute(
            "INSERT INTO salida(instante, resultado) VALUES (?1, 'incierto')",
            [ahora],
        )?;
        let id = tx.last_insert_rowid();
        tx.commit()?;
        Ok(Some(id))
    }

    pub(crate) fn confirmar_envio(&self, id: i64) -> Result<()> {
        self.conexion()?.execute(
            "UPDATE salida SET resultado = 'enviado' WHERE id = ?1",
            [id],
        )?;
        Ok(())
    }
}

pub(crate) fn verificar_sin_red(dir: &Path, clave: &str) -> Result<()> {
    let path = dir.join("verificacion.db");
    let registro = Registro::abrir(&path, clave)?;
    let evento = || Evento::nuevo("chat-sintetico", "autor-sintetico", "m1", false, true);
    registro.guardar(&[evento(), evento()])?;
    ensure!(
        registro.resumen()? == (1, 0, 1, 0),
        "Falló la deduplicación"
    );
    let id = registro
        .reservar_envio(1_000)?
        .context("Faltó la primera reserva")?;
    ensure!(
        registro.reservar_envio(1_001)?.is_none(),
        "Falló la pausa entre envíos"
    );
    drop(registro);
    ensure!(
        Registro::abrir(&path, "clave-de-prueba-incorrecta").is_err(),
        "La clave incorrecta abrió el registro"
    );
    let registro = Registro::abrir(&path, clave)?;
    ensure!(
        registro.resumen()? == (1, 0, 1, 1),
        "La reserva incierta no sobrevivió al reinicio"
    );
    ensure!(
        registro.reservar_envio(1_030)?.is_none(),
        "La pausa no sobrevivió al reinicio"
    );
    registro.confirmar_envio(id)?;
    for instante in [1060, 1120, 1180, 1240, 1300] {
        ensure!(
            registro.reservar_envio(instante)?.is_some(),
            "Faltó una reserva permitida"
        );
    }
    ensure!(
        registro.reservar_envio(1360)?.is_none(),
        "Falló el límite diario"
    );
    Ok(())
}
