const fs = require('fs');
const os = require('os');
const path = require('path');

const cerrar = (bd) =>
    new Promise((resolver, rechazar) => {
        bd.close((error) => {
            if (error) return rechazar(error);
            resolver();
        });
    });

const obtenerTodos = (bd, sql, parametros = []) =>
    new Promise((resolver, rechazar) => {
        bd.all(sql, parametros, (error, filas) => {
            if (error) return rechazar(error);
            resolver(filas);
        });
    });

const rutaTemporal = () =>
    path.join(
        os.tmpdir(),
        `jueguitof-init-seed-${process.pid}-${Date.now()}-${Math.random()
            .toString(16)
            .slice(2)}.db`
    );

const conBaseDatosInicializada = async (valorSeed, prueba) => {
    const ruta = rutaTemporal();
    const dbPathAnterior = process.env.DB_PATH;
    const seedAnterior = process.env.SEED_RANKING_PRUEBA;

    process.env.DB_PATH = ruta;
    if (valorSeed === undefined) {
        delete process.env.SEED_RANKING_PRUEBA;
    } else {
        process.env.SEED_RANKING_PRUEBA = valorSeed;
    }

    jest.resetModules();
    const bd = require('../BD/base-datos');

    try {
        await bd.inicializacionLista;
        await prueba(bd);
    } finally {
        await cerrar(bd);
        if (fs.existsSync(ruta)) fs.unlinkSync(ruta);

        if (dbPathAnterior === undefined) {
            delete process.env.DB_PATH;
        } else {
            process.env.DB_PATH = dbPathAnterior;
        }

        if (seedAnterior === undefined) {
            delete process.env.SEED_RANKING_PRUEBA;
        } else {
            process.env.SEED_RANKING_PRUEBA = seedAnterior;
        }
        jest.resetModules();
    }
};

describe('Semilla automática al inicializar la base de datos', () => {
    it('siembra los 5 usuarios por defecto', async () => {
        await conBaseDatosInicializada(undefined, async (bd) => {
            const filas = await obtenerTodos(
                bd,
                `SELECT usuario FROM usuarios
                 ORDER BY rp ASC`
            );

            expect(filas.map((fila) => fila.usuario)).toEqual([
                'Manguito',
                'ExportDark',
                'FGMC',
                'Kamurai',
                'EnriqueWTF'
            ]);
        });
    });

    it.each(['0', 'false'])(
        'omite la siembra cuando SEED_RANKING_PRUEBA=%p',
        async (valorSeed) => {
            await conBaseDatosInicializada(valorSeed, async (bd) => {
                const filas = await obtenerTodos(
                    bd,
                    'SELECT usuario FROM usuarios'
                );

                expect(filas).toHaveLength(0);
            });
        }
    );
});
