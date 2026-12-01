const path = require('path');

process.env.DB_PATH =
    process.env.DB_PATH || path.join(__dirname, '..', 'BD', 'usuarios.db');

// Este script siembra explícitamente; evitamos una doble siembra automática.
process.env.SEED_RANKING_PRUEBA = '0';

const bd = require('../BD/base-datos');
const { sembrarUsuariosRankedPrueba } = require('../BD/semilla-ranked-prueba');

const cerrarBd = () =>
    new Promise((resolver) => {
        bd.close(() => resolver());
    });

bd.inicializacionLista
    .then(() => sembrarUsuariosRankedPrueba(bd))
    .then(async () => {
        await cerrarBd();
        process.exit(0);
    })
    .catch(async (error) => {
        console.error('Error al sembrar ranking de prueba:', error.message);
        await cerrarBd();
        process.exit(1);
    });
