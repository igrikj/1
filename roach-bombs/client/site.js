// Для сайта Labs: модели и свет лежат рядом со страницей. Играть можно с ботами или в комнате с друзьями (server/online.js).
import { playBots } from './bots.js';
import { connectWs } from './net.js';
globalThis.__ASSETS = 'assets/';
playBots({ online: (onMsg, onClose) => connectWs(onMsg, onClose, `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/just-another-roach/ws`) });
