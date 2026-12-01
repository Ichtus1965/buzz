// Fichier Velo : backend/http-functions.js
// Serveur du calendrier de l'Avent LDT+ 2026 (constellation, compteurs, inscriptions).
// Adresses publiques : https://www.appreciative-inquiry.fr/_functions/state, /action, /org, /inscription
import { response } from 'wix-http-functions';
import wixData from 'wix-data';

const OPT = { suppressAuth: true };
const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json'
};

function reply(body, status = 200) {
  return response({ status, headers: HEADERS, body: JSON.stringify(body) });
}

async function readBody(request) {
  try {
    return JSON.parse(await request.body.text());
  } catch (e) {
    return null;
  }
}

function text(v, max) {
  return String(v == null ? '' : v).trim().slice(0, max);
}

function days(v) {
  let a = v;
  if (typeof a === 'string') {
    try { a = JSON.parse(a); } catch (e) { a = []; }
  }
  if (!Array.isArray(a)) return [];
  return [...new Set(a.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 25))];
}

function validUid(uid) {
  return typeof uid === 'string' && /^v[a-z0-9]{4,20}$/.test(uid);
}

async function upsertByUid(collection, uid, fields) {
  const found = await wixData.query(collection).eq('uid', uid).limit(1).find(OPT);
  if (found.items.length) {
    return wixData.update(collection, Object.assign({}, found.items[0], fields), OPT);
  }
  return wixData.insert(collection, Object.assign({ uid }, fields), OPT);
}

async function all(collection) {
  let res = await wixData.query(collection).limit(1000).find(OPT);
  let items = res.items;
  while (res.hasNext()) {
    res = await res.next();
    items = items.concat(res.items);
  }
  return items;
}

export function options_state() { return reply({}); }
export function options_action() { return reply({}); }
export function options_org() { return reply({}); }
export function options_inscription() { return reply({}); }

// Etat partagé : compteurs par jour et organisations de la constellation
export async function get_state() {
  try {
    const [actions, parts] = await Promise.all([all('AventActions'), all('AventParticipants')]);
    const q = {};
    const d = {};
    actions.forEach(a => {
      days(a.q).forEach(n => { q[n] = (q[n] || 0) + 1; });
      days(a.d).forEach(n => { d[n] = (d[n] || 0) + 1; });
    });
    const byOrg = {};
    let participants = 0;
    parts.forEach(p => {
      const name = text(p.org, 60);
      if (!name) return;
      participants++;
      const key = name.toLowerCase();
      byOrg[key] = byOrg[key] || { name, count: 0 };
      byOrg[key].count++;
    });
    const orgs = Object.values(byOrg).sort((a, b) => b.count - a.count).slice(0, 200);
    return reply({ counts: { q, d }, orgs, participants });
  } catch (e) {
    return reply({ error: 'state' }, 500);
  }
}

// "J'ai médité la question" / "J'ai relevé le défi"
export async function post_action(request) {
  const b = await readBody(request);
  if (!b || !validUid(b.uid)) return reply({ error: 'uid' }, 400);
  try {
    await upsertByUid('AventActions', b.uid, { q: JSON.stringify(days(b.q)), d: JSON.stringify(days(b.d)) });
    return reply({ ok: true });
  } catch (e) {
    return reply({ error: 'action' }, 500);
  }
}

// Organisation affichée dans la constellation
export async function post_org(request) {
  const b = await readBody(request);
  const org = b ? text(b.org, 60) : '';
  if (!b || !validUid(b.uid) || !org) return reply({ error: 'org' }, 400);
  try {
    await upsertByUid('AventParticipants', b.uid, { org });
    return reply({ ok: true });
  } catch (e) {
    return reply({ error: 'org' }, 500);
  }
}

// Inscription "Retrouvez du souffle en 2027"
export async function post_inscription(request) {
  const b = await readBody(request);
  const email = b ? text(b.email, 120) : '';
  if (!b || !validUid(b.uid) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || b.consentement !== true) {
    return reply({ error: 'inscription' }, 400);
  }
  try {
    await upsertByUid('AventInscriptions', b.uid, {
      prenom: text(b.prenom, 60),
      nom: text(b.nom, 60),
      email,
      fonction: text(b.fonction, 60),
      organisation: text(b.organisation, 80),
      consentement: true,
      defisReleves: Number(b.defisReleves) || 0,
      dateInscription: new Date()
    });
    return reply({ ok: true });
  } catch (e) {
    return reply({ error: 'inscription' }, 500);
  }
}
