const bcrypt = require('bcrypt');

const USUARIOS_RANKED_PRUEBA = Object.freeze([
    {
        usuario: 'Manguito',
        rp: 65,
        partidas_ranked: 6,
        victorias_ranked: 4,
        derrotas_ranked: 2
    },
    {
        usuario: 'ExportDark',
        rp: 275,
        partidas_ranked: 16,
        victorias_ranked: 13,
        derrotas_ranked: 3
    },
    {
        usuario: 'FGMC',
        rp: 565,
        partidas_ranked: 30,
        victorias_ranked: 26,
        derrotas_ranked: 4
    },
    {
        usuario: 'Kamurai',
        rp: 665,
        partidas_ranked: 35,
        victorias_ranked: 30,
        derrotas_ranked: 5
    },
    {
        usuario: 'EnriqueWTF',
        rp: 810,
        partidas_ranked: 40,
        victorias_ranked: 35,
        derrotas_ranked: 5
    }
]);

const USUARIOS_RANKED_PRUEBA_ANTERIORES = Object.freeze([
    'seed_bronce',
    'seed_plata',
    'seed_oro',
    'seed_platino',
    'seed_diamante'
]);

const CONTRASENA_SEED_HASH =
    '$2b$10$DGemIjWqxM/ax8xI5F/XCu8TQ5DcMJLr0uxXxe/AyvhyoBM/sr55q';

const debeSembrarUsuariosRankedPrueba = (entorno = process.env) => {
    const valor = String(entorno.SEED_RANKING_PRUEBA || '')
        .trim()
        .toLowerCase();
    return valor !== '0' && valor !== 'false';
};

const ejecutar = (bd, sql, parametros = []) =>
    new Promise((resolver, rechazar) => {
        bd.run(sql, parametros, function (error) {
            if (error) return rechazar(error);
            resolver(this);
        });
    });

const obtener = (bd, sql, parametros = []) =>
    new Promise((resolver, rechazar) => {
        bd.get(sql, parametros, (error, fila) => {
            if (error) return rechazar(error);
            resolver(fila);
        });
    });

const obtenerTodos = (bd, sql, parametros = []) =>
    new Promise((resolver, rechazar) => {
        bd.all(sql, parametros, (error, filas) => {
            if (error) return rechazar(error);
            resolver(filas);
        });
    });

const asegurarEsquemaRanked = async (bd) => {
    await ejecutar(
        bd,
        `CREATE TABLE IF NOT EXISTS usuarios (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            usuario TEXT UNIQUE NOT NULL,
            contrasena TEXT NOT NULL
        )`
    );

    const columnas = await obtenerTodos(bd, 'PRAGMA table_info(usuarios)');
    const nombres = new Set(columnas.map((columna) => columna.name));
    const columnasRanked = [
        { nombre: 'rp', definicion: 'INTEGER NOT NULL DEFAULT 0' },
        { nombre: 'partidas_ranked', definicion: 'INTEGER NOT NULL DEFAULT 0' },
        { nombre: 'victorias_ranked', definicion: 'INTEGER NOT NULL DEFAULT 0' },
        { nombre: 'derrotas_ranked', definicion: 'INTEGER NOT NULL DEFAULT 0' }
    ];

    for (const { nombre, definicion } of columnasRanked) {
        if (!nombres.has(nombre)) {
            await ejecutar(
                bd,
                `ALTER TABLE usuarios ADD COLUMN ${nombre} ${definicion}`
            );
        }
    }

    await ejecutar(
        bd,
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_usuarios_usuario_nocase ON usuarios(LOWER(usuario))'
    );
};

const sembrarUsuariosRankedPrueba = async (bd, opciones = {}) => {
    const logger = opciones.logger || console;
    const contrasenaHash =
        opciones.contrasenaHash ||
        (opciones.contrasenaPlana
            ? await bcrypt.hash(opciones.contrasenaPlana, 10)
            : CONTRASENA_SEED_HASH);

    await asegurarEsquemaRanked(bd);
    await ejecutar(bd, 'BEGIN IMMEDIATE');
    try {
        const marcadoresAnteriores = USUARIOS_RANKED_PRUEBA_ANTERIORES.map(
            () => '?'
        ).join(', ');
        await ejecutar(
            bd,
            `DELETE FROM usuarios WHERE LOWER(usuario) IN (${marcadoresAnteriores})`,
            USUARIOS_RANKED_PRUEBA_ANTERIORES
        );

        for (const usuarioSeed of USUARIOS_RANKED_PRUEBA) {
            const existente = await obtener(
                bd,
                'SELECT id FROM usuarios WHERE LOWER(usuario) = LOWER(?)',
                [usuarioSeed.usuario]
            );

            if (existente) {
                await ejecutar(
                    bd,
                    `UPDATE usuarios
                     SET rp = ?, partidas_ranked = ?, victorias_ranked = ?, derrotas_ranked = ?
                     WHERE id = ?`,
                    [
                        usuarioSeed.rp,
                        usuarioSeed.partidas_ranked,
                        usuarioSeed.victorias_ranked,
                        usuarioSeed.derrotas_ranked,
                        existente.id
                    ]
                );
            } else {
                await ejecutar(
                    bd,
                    `INSERT INTO usuarios (usuario, contrasena, rp, partidas_ranked, victorias_ranked, derrotas_ranked)
                     VALUES (?, ?, ?, ?, ?, ?)`,
                    [
                        usuarioSeed.usuario,
                        contrasenaHash,
                        usuarioSeed.rp,
                        usuarioSeed.partidas_ranked,
                        usuarioSeed.victorias_ranked,
                        usuarioSeed.derrotas_ranked
                    ]
                );
            }
        }
        await ejecutar(bd, 'COMMIT');
    } catch (error) {
        try {
            await ejecutar(bd, 'ROLLBACK');
        } catch (errorRollback) {
            logger.warn(
                'No se pudo revertir la semilla ranked de prueba:',
                errorRollback.message
            );
        }
        throw error;
    }

    logger.info(
        `Semilla ranked de prueba aplicada: ${USUARIOS_RANKED_PRUEBA.length} usuarios.`
    );
    return USUARIOS_RANKED_PRUEBA.map((usuario) => ({ ...usuario }));
};

module.exports = {
    USUARIOS_RANKED_PRUEBA,
    USUARIOS_RANKED_PRUEBA_ANTERIORES,
    CONTRASENA_SEED_HASH,
    debeSembrarUsuariosRankedPrueba,
    sembrarUsuariosRankedPrueba
};
