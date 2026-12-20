// Offline-first protection: bundled blocklists + Scam Guard heuristics.
const fs = require('fs');
const path = require('path');
const net = require('net');

const DATA = path.join(__dirname, '..', 'data');

function loadList(name) {
  const set = new Set();
  for (const f of [name + '.txt', 'seed-' + name + '.txt']) {
    try {
      for (const line of fs.readFileSync(path.join(DATA, f), 'utf8').split('\n')) {
        const d = line.trim();
        if (d && d[0] !== '#') set.add(d);
      }
    } catch (e) {}
  }
  return set;
}

const lists = { ads: new Set(), security: new Set() };
function load() {
  lists.ads = loadList('ads');
  lists.security = loadList('security');
  return { ads: lists.ads.size, security: lists.security.size };
}

function inSet(set, host) {
  let h = host;
  while (h) {
    if (set.has(h)) return true;
    const i = h.indexOf('.');
    if (i < 0) return false;
    h = h.slice(i + 1);
  }
  return false;
}

// Simplified registrable-domain logic (handles common two-part public suffixes).
const SECOND_LEVEL = new Set(['co', 'com', 'net', 'org', 'gov', 'edu', 'ac', 'or', 'ne', 'go', 'gob', 'mil', 'nic']);
function registrable(host) {
  const p = host.split('.');
  if (p.length <= 2) return host;
  const n = p.length;
  if (p[n - 1].length === 2 && SECOND_LEVEL.has(p[n - 2])) return p.slice(n - 3).join('.');
  return p.slice(n - 2).join('.');
}
function tld(host) { return host.split('.').pop(); }

const BRANDS = {
  paypal: ['paypal.com', 'paypal.me', 'paypalobjects.com'],
  apple: ['apple.com', 'icloud.com', 'apple.news', 'cdn-apple.com', 'mzstatic.com'],
  icloud: ['icloud.com', 'apple.com'],
  google: ['google.com', 'googleusercontent.com', 'gstatic.com', 'googleapis.com', 'youtube.com', 'gmail.com', 'goo.gl', 'g.co', 'withgoogle.com', 'blog.google', 'google'],
  gmail: ['gmail.com', 'google.com'],
  microsoft: ['microsoft.com', 'live.com', 'office.com', 'outlook.com', 'microsoftonline.com', 'msn.com', 'bing.com', 'xbox.com', 'azure.com', 'windows.com', 'office365.com', 'sharepoint.com', 'skype.com', 'microsoft365.com', 'onenote.com', 'onedrive.com', 'clipchamp.com', 'cloud.microsoft', 'microsoft'],
  outlook: ['outlook.com', 'live.com', 'microsoft.com', 'office.com'],
  office365: ['office365.com', 'office.com', 'microsoft.com'],
  amazon: ['amazon.com', 'amazon.in', 'amazon.co.uk', 'amazon.de', 'amazon.ca', 'amazon.fr', 'amazon.it', 'amazon.es', 'amazon.co.jp', 'amazon.com.au', 'amazonaws.com', 'media-amazon.com', 'a2z.com', 'amazon.dev'],
  facebook: ['facebook.com', 'fb.com', 'fbcdn.net', 'meta.com', 'messenger.com'],
  instagram: ['instagram.com', 'cdninstagram.com'],
  whatsapp: ['whatsapp.com', 'whatsapp.net'],
  netflix: ['netflix.com', 'nflxext.com', 'nflximg.net'],
  chase: ['chase.com', 'jpmorganchase.com', 'jpmorgan.com'],
  wellsfargo: ['wellsfargo.com', 'wf.com'],
  bankofamerica: ['bankofamerica.com', 'bofa.com', 'ml.com'],
  citibank: ['citibank.com', 'citi.com'],
  coinbase: ['coinbase.com'],
  binance: ['binance.com', 'binance.us'],
  metamask: ['metamask.io'],
  steam: ['steampowered.com', 'steamcommunity.com', 'steamstatic.com'],
  steamcommunity: ['steamcommunity.com'],
  roblox: ['roblox.com', 'rbxcdn.com'],
  discord: ['discord.com', 'discord.gg', 'discordapp.com', 'discord.media'],
  dropbox: ['dropbox.com', 'dropboxusercontent.com'],
  docusign: ['docusign.com', 'docusign.net'],
  linkedin: ['linkedin.com', 'licdn.com'],
  twitter: ['twitter.com', 'x.com', 'twimg.com', 't.co'],
  ebay: ['ebay.com', 'ebay.co.uk', 'ebay.de', 'ebay.ca', 'ebay.com.au', 'ebayimg.com'],
  walmart: ['walmart.com', 'walmartimages.com'],
  usps: ['usps.com', 'usps.gov'],
  fedex: ['fedex.com'],
  dhl: ['dhl.com', 'dhl.de'],
  irs: ['irs.gov'],
  yathinlooops: ['yathinlooops.pages.dev', 'yathinlooops.workers.dev']
};
const BRAND_NAMES = Object.keys(BRANDS);

const SUSPICIOUS_TLDS = new Set(['zip', 'mov', 'xyz', 'top', 'tk', 'ml', 'ga', 'cf', 'gq', 'work', 'click', 'country', 'kim', 'cricket', 'science', 'party', 'gdn', 'loan', 'men', 'review', 'racing', 'win', 'bid', 'stream', 'download', 'icu', 'cyou', 'rest', 'buzz', 'cam', 'monster', 'sbs', 'lol', 'quest', 'cfd', 'bond', 'shop', 'live', 'info', 'online', 'site', 'website', 'space', 'fun', 'pw', 'cc', 'su', 'ru.com', 'link', 'help', 'support', 'best', 'beauty', 'hair', 'skin', 'makeup', 'boats', 'autos', 'yachts', 'mom', 'xin', 'ink', 'vip', 'today']);
const LURE_WORDS = ['login', 'log-in', 'signin', 'sign-in', 'verify', 'verification', 'account', 'secure', 'security', 'update', 'wallet', 'unlock', 'suspended', 'billing', 'confirm', 'password', 'recover', 'support', 'helpdesk', 'webscr', 'auth', 'bank', 'invoice', 'refund', 'claim', 'reward', 'gift', 'airdrop'];

function officialFor(brand, host) {
  return BRANDS[brand].some(d => host === d || host.endsWith('.' + d));
}

const HOMO = [[/rn/g, 'm'], [/vv/g, 'w'], [/0/g, 'o'], [/1/g, 'l'], [/3/g, 'e'], [/4/g, 'a'], [/5/g, 's'], [/7/g, 't'], [/8/g, 'b'], [/\$/g, 's'], [/!/g, 'i']];
function normalize(s) { let t = s.toLowerCase(); for (const [a, b] of HOMO) t = t.replace(a, b); return t.replace(/i/g, 'l'); }

function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
  }
  return dp[a.length][b.length];
}

function isPrivateIp(host) {
  if (net.isIPv4(host)) {
    const [a, b] = host.split('.').map(Number);
    return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254) || a === 0 || a === 100 && b >= 64 && b <= 127;
  }
  const h = host.replace(/^\[|\]$/g, '');
  return h === '::1' || /^f[cd]/i.test(h) || /^fe80/i.test(h);
}

function lookalike(host) {
  const reg = registrable(host);
  const regLabel = reg.split('.')[0];
  const tokens = host.split(/[.-]/).filter(Boolean);
  const labels = host.split('.');
  for (const brand of BRAND_NAMES) {
    if (officialFor(brand, host)) return null; // a real brand domain is never a lookalike
  }
  for (const brand of BRAND_NAMES) {
    // 1) brand appears as a whole token somewhere other than as the plain registrable label
    if (tokens.includes(brand)) {
      const subTokens = labels.slice(0, -reg.split('.').length).join('.').split(/[.-]/).filter(Boolean);
      const regTokens = regLabel.split('-');
      const lure = LURE_WORDS.some(w => host.includes(w.replace('-', ''))) || SUSPICIOUS_TLDS.has(tld(host));
      if (subTokens.includes(brand) && !subTokens.every(t => t === 'www')) {
        // e.g. paypal.com.evil.net or login.paypal.secure-site.net
        return `the address uses the name "${brand}" but is not an official ${brand} website (${reg})`;
      }
      if (regTokens.includes(brand) && regLabel !== brand && lure) {
        // e.g. paypal-login-secure.xyz, chase-secure.online
        return `the address uses the name "${brand}" but is not an official ${brand} website (${reg})`;
      }
      if (regLabel === brand && SUSPICIOUS_TLDS.has(tld(host))) {
        return `the address uses the name "${brand}" on an unusual domain ending (.${tld(host)}) and is not an official ${brand} website`;
      }
    }
    // 2) brand glued to lure words inside one label, e.g. paypalsecure-login
    for (const lab of labels.slice(0, -1)) {
      if (lab !== brand && lab.includes(brand) && LURE_WORDS.some(w => lab.includes(w.replace('-', '')))) {
        return `the address mixes "${brand}" with words like "login" or "verify" but is not an official ${brand} website`;
      }
    }
    // 3) typosquats / homoglyphs on the registrable label, e.g. paypa1.com, gooogle.com, arnazon.com
    if (brand.length >= 5 && regLabel !== brand) {
      const n = normalize(regLabel), b = normalize(brand);
      if (n === b || lev(regLabel, brand) === 1 || lev(n, b) === 1) {
        return `"${reg}" looks very similar to ${brand} but is a different website`;
      }
    }
  }
  return null;
}

// Checks done before a page loads. Returns null or { kind, reason }.
function checkNavigation(url, opts) {
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return null;
  if (neverBlock(host)) return null;
  if (inSet(lists.security, host)) {
    return { kind: 'malware', reason: `${host} is on Prism's list of known malware and phishing sites.` };
  }
  if (!opts.scamGuard) return null;
  const bare = host.replace(/^\[|\]$/g, '');
  if (net.isIP(bare)) {
    if (isPrivateIp(bare)) return null;
    return { kind: 'scam', reason: 'This site is opened by a raw IP address instead of a name. Real banks and shops almost never do this.' };
  }
  if (host.split('.').some(l => l.startsWith('xn--'))) {
    return { kind: 'scam', reason: `This address (${host}) uses special international characters, which scammers use to imitate real websites.` };
  }
  const look = lookalike(host);
  if (look) return { kind: 'scam', reason: `Scam Guard thinks this may be a fake site: ${look}.` };
  const t = tld(host);
  if (SUSPICIOUS_TLDS.has(t)) {
    const lure = LURE_WORDS.find(w => host.includes(w));
    if (lure) return { kind: 'scam', reason: `This site uses an unusual domain ending (.${t}) together with the word "${lure}" in its address, a common phishing pattern.` };
  }
  return null;
}

function suspiciousTld(host) { return SUSPICIOUS_TLDS.has(tld(host)); }
// Never blocked by the ad blocker or the block lists: Google search/sign-in/fonts/APIs and Yathin Looops.
const NEVER_BLOCK = new Set(['google.com', 'gstatic.com', 'googleapis.com', 'googleusercontent.com', 'yathinlooops.pages.dev', 'yathinapps.github.io']);
function neverBlock(host) { return inSet(NEVER_BLOCK, String(host || '').toLowerCase().replace(/^www\./, '')); }
function isSecurityBlocked(host) { return !neverBlock(host) && inSet(lists.security, host); }
function isAd(host) { return !neverBlock(host) && inSet(lists.ads, host); }
function canUpgrade(host) {
  const bare = host.replace(/^\[|\]$/g, '');
  if (net.isIP(bare)) return false;
  if (!host.includes('.')) return false;
  return !/(\.local|\.lan|\.home|\.internal|\.localhost|\.test|\.invalid|\.example)$/.test(host) && host !== 'localhost';
}

module.exports = { neverBlock, load, lists, checkNavigation, suspiciousTld, isSecurityBlocked, isAd, canUpgrade, registrable, lookalike };
