import { startApp } from './main.js';
import { connectWs } from './net.js';
startApp({ connect: (onMsg, onClose) => connectWs(onMsg, onClose) });
