// Адрес, по которому друзья из той же сети откроют игру.
import dgram from 'node:dgram';
import { networkInterfaces } from 'node:os';

const VIRTUAL = /vethernet|virtualbox|vmware|wsl|docker|hyper-v|tailscale|zerotier|hamachi|radmin|wireguard|tunnel|vpn|tap|tun\d|br-|veth/i;

/** Адрес сетевой карты, через которую компьютер выходит в сеть. Пакеты при этом не отправляются. */
const routed = () => new Promise((ok) => {
  const s = dgram.createSocket('udp4');
  const end = (v) => { try { s.close(); } catch { /* уже закрыт */ } ok(v); };
  s.on('error', () => end(null));
  s.connect(53, '192.0.2.1', () => end(s.address().address));
});

/** Чем меньше число, тем вероятнее, что это домашняя сеть. */
export function score({ name, address }, main) {
  let n = address === main ? 0 : 2;
  if (VIRTUAL.test(name) || address.startsWith('192.168.56.')) n += 10;
  if (address.startsWith('169.254.')) n += 20; // сеть не подключена
  if (!/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address)) n += 5;
  return n;
}

export async function lanAddresses() {
  const main = await routed(), all = [];
  for (const [name, list] of Object.entries(networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) all.push({ name, address: a.address });
  return all.map((a) => ({ ...a, n: score(a, main) })).filter((a) => a.n < 20).sort((a, b) => a.n - b.n).map((a) => a.address);
}
