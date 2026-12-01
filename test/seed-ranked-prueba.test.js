const fs = require('fs');
const os = require('os');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const {
    USUARIOS_RANKED_PRUEBA_ANTERIORES,
    debeSembrarUsuariosRankedPrueba,
    sembrarUsuariosRankedPrueba
} = require('../BD/semilla-ranked-prueba');
const rangos = require('../config/rangos');

const ejecutar = (bd, sql, parametros = []) =>
    new Promise((resolver, rechazar) => {
        bd.run(sql, parametros, function (error) {
            if (error) return rechazar(error);
            resolver(this);
        });
    });

const obtenerTodos = (bd, sql, parametros = []) =>
    new Promise((resolver, rechazar) => {
        bd.all(sql, parametros, (error, filas) => {
            if (error) return rechazar(error);
            resolver(filas);
        });
    });

const cerrar = (bd) =>
    new Promise((resolver, rechazar) => {
        bd.close((error) => {
            if (error) return rechazar(error);
            resolver();
        });
    });

describe('Configuración de la semilla ranked de prueba', () => {
    it.each([undefined, '', '1', 'true', 'TRUE', 'yes'])(
        'siembra por defecto con SEED_RANKING_PRUEBA=%p',
        (valor) => {
            expect(
                debeSembrarUsuariosRankedPrueba({ SEED_RANKING_PRUEBA: valor })
            ).toBe(true);
        }
    );

    it.each(['0', 'false', 'FALSE', ' false '])(
        'omite la siembra con SEED_RANKING_PRUEBA=%p',
        (valor) => {
            expect(
                debeSembrarUsuariosRankedPrueba({ SEED_RANKING_PRUEBA: valor })
            ).toBe(false);
        }
    );
});

describe('Semilla ranked de prueba', () => {
    let rutaBdTemporal;
    let bd;

    beforeEach(async () => {
        rutaBdTemporal = path.join(
            os.tmpdir(),
            `jueguitof-seed-ranked-${process.pid}-${Date.now()}.db`
        );
        bd = new sqlite3.Database(rutaBdTemporal);
        await ejecutar(
            bd,
            `CREATE TABLE usuarios (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                usuario TEXT UNIQUE NOT NULL,
                contrasena TEXT NOT NULL,
                rp INTEGER NOT NULL DEFAULT 0,
                partidas_ranked INTEGER NOT NULL DEFAULT 0,
                victorias_ranked INTEGER NOT NULL DEFAULT 0,
                derrotas_ranked INTEGER NOT NULL DEFAULT 0
            )`
        );
        await ejecutar(
            bd,
            'CREATE UNIQUE INDEX idx_usuarios_usuario_nocase ON usuarios(LOWER(usuario))'
        );
    });

    afterEach(async () => {
        if (bd) await cerrar(bd);
        if (rutaBdTemporal && fs.existsSync(rutaBdTemporal)) {
            fs.unlinkSync(rutaBdTemporal);
        }
    });

    it('inserta 5 usuarios de prueba con ligas y estadísticas coherentes', async () => {
        await sembrarUsuariosRankedPrueba(bd, { logger: { info() {}, warn() {} } });

        const filas = await obtenerTodos(
            bd,
            `SELECT usuario, rp, partidas_ranked, victorias_ranked, derrotas_ranked
             FROM usuarios
             ORDER BY rp ASC`
        );
        const esperados = [
            {
                usuario: 'Manguito',
                rp: 65,
                partidas_ranked: 6,
                victorias_ranked: 4,
                derrotas_ranked: 2,
                liga: 'Bronce',
                division: 'III'
            },
            {
                usuario: 'ExportDark',
                rp: 275,
                partidas_ranked: 16,
                victorias_ranked: 13,
                derrotas_ranked: 3,
                liga: 'Plata',
                division: 'III'
            },
            {
                usuario: 'FGMC',
                rp: 565,
                partidas_ranked: 30,
                victorias_ranked: 26,
                derrotas_ranked: 4,
                liga: 'Oro',
                division: 'I'
            },
            {
                usuario: 'Kamurai',
                rp: 665,
                partidas_ranked: 35,
                victorias_ranked: 30,
                derrotas_ranked: 5,
                liga: 'Platino',
                division: 'III'
            },
            {
                usuario: 'EnriqueWTF',
                rp: 810,
                partidas_ranked: 40,
                victorias_ranked: 35,
                derrotas_ranked: 5,
                liga: 'Diamante',
                division: 'IV'
            }
        ];

        expect(filas).toHaveLength(esperados.length);
        expect(filas.map((fila) => fila.usuario)).toEqual(
            esperados.map((esperado) => esperado.usuario)
        );

        for (const fila of filas) {
            const datos = esperados.find(
                (esperado) => esperado.usuario === fila.usuario
            );
            expect(datos).toBeDefined();
            expect(fila.rp).toBe(datos.rp);
            expect(fila.partidas_ranked).toBe(datos.partidas_ranked);
            expect(fila.victorias_ranked).toBe(datos.victorias_ranked);
            expect(fila.derrotas_ranked).toBe(datos.derrotas_ranked);
            expect(fila.victorias_ranked + fila.derrotas_ranked).toBe(
                fila.partidas_ranked
            );
            expect(fila.rp).toBeLessThanOrEqual(25 * fila.victorias_ranked);
            expect(rangos.obtenerLiga(fila.rp).nombre).toBe(datos.liga);
            expect(rangos.obtenerDivision(fila.rp)).toBe(datos.division);
        }
    });

    it('elimina los usuarios con los nombres anteriores antes de sembrar', async () => {
        for (const usuario of USUARIOS_RANKED_PRUEBA_ANTERIORES) {
            await ejecutar(
                bd,
                'INSERT INTO usuarios (usuario, contrasena) VALUES (?, ?)',
                [usuario, 'hash-anterior']
            );
        }

        await sembrarUsuariosRankedPrueba(bd, { logger: { info() {}, warn() {} } });

        const marcadores = USUARIOS_RANKED_PRUEBA_ANTERIORES.map(() => '?').join(
            ', '
        );
        const anteriores = await obtenerTodos(
            bd,
            `SELECT usuario FROM usuarios
             WHERE LOWER(usuario) IN (${marcadores})`,
            USUARIOS_RANKED_PRUEBA_ANTERIORES
        );
        const filas = await obtenerTodos(
            bd,
            'SELECT usuario FROM usuarios ORDER BY rp ASC'
        );

        expect(anteriores).toHaveLength(0);
        expect(filas.map((fila) => fila.usuario)).toEqual([
            'Manguito',
            'ExportDark',
            'FGMC',
            'Kamurai',
            'EnriqueWTF'
        ]);
    });

    it('es idempotente y no duplica usuarios en ejecuciones repetidas', async () => {
        await sembrarUsuariosRankedPrueba(bd, { logger: { info() {}, warn() {} } });
        await ejecutar(
            bd,
            `UPDATE usuarios SET rp = 1, partidas_ranked = 1, victorias_ranked = 1, derrotas_ranked = 0
             WHERE usuario = 'FGMC'`
        );

        await sembrarUsuariosRankedPrueba(bd, { logger: { info() {}, warn() {} } });

        const filas = await obtenerTodos(
            bd,
            `SELECT usuario, rp, partidas_ranked, victorias_ranked, derrotas_ranked
             FROM usuarios`
        );
        const fgmc = filas.find((fila) => fila.usuario === 'FGMC');

        expect(filas).toHaveLength(5);
        expect(fgmc.rp).toBe(565);
        expect(fgmc.partidas_ranked).toBe(30);
        expect(fgmc.victorias_ranked).toBe(26);
        expect(fgmc.derrotas_ranked).toBe(4);
    });
});
