import fs from 'node:fs';
import path from 'node:path';
import { runItemSubmissionWorkflow } from './agents/orchestrator.js';

function createSampleSvg(filename, uploadsDir, { bg1, bg2, accent, label, iconShape }) {
  const filePath = path.join(uploadsDir, filename);
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  let shapeSvg = '';
  if (iconShape === 'laptop') {
    shapeSvg = `
      <rect x="95" y="75" width="210" height="135" rx="12" fill="${bg1}" stroke="${accent}" stroke-width="5"/>
      <rect x="110" y="90" width="180" height="105" rx="6" fill="#0f172a"/>
      <polygon points="155,145 190,115 225,145" fill="${accent}" opacity="0.85"/>
      <circle cx="255" cy="108" r="10" fill="#ef4444"/>
      <rect x="70" y="214" width="260" height="16" rx="8" fill="${bg2}"/>
    `;
  } else if (iconShape === 'wallet') {
    shapeSvg = `
      <rect x="95" y="85" width="210" height="130" rx="16" fill="${bg1}" stroke="${accent}" stroke-width="4"/>
      <rect x="235" y="130" width="80" height="42" rx="10" fill="${bg2}" stroke="${accent}" stroke-width="3"/>
      <circle cx="255" cy="151" r="6" fill="${accent}"/>
      <line x1="115" y1="105" x2="285" y2="105" stroke="${accent}" stroke-dasharray="6 6" stroke-width="2"/>
    `;
  } else if (iconShape === 'headphones') {
    shapeSvg = `
      <path d="M120 175 C120 85, 280 85, 280 175" fill="none" stroke="${bg1}" stroke-width="18" stroke-linecap="round"/>
      <rect x="100" y="155" width="38" height="70" rx="16" fill="${bg2}" stroke="${accent}" stroke-width="4"/>
      <rect x="262" y="155" width="38" height="70" rx="16" fill="${bg2}" stroke="${accent}" stroke-width="4"/>
    `;
  } else if (iconShape === 'bottle') {
    shapeSvg = `
      <rect x="172" y="55" width="56" height="24" rx="6" fill="#1e293b"/>
      <rect x="155" y="79" width="90" height="165" rx="22" fill="${bg1}" stroke="${accent}" stroke-width="4"/>
      <circle cx="200" cy="155" r="22" fill="${bg2}" opacity="0.9"/>
    `;
  } else if (iconShape === 'idcard') {
    shapeSvg = `
      <line x1="200" y1="20" x2="200" y2="75" stroke="${accent}" stroke-width="8"/>
      <rect x="95" y="75" width="210" height="145" rx="14" fill="${bg1}" stroke="${accent}" stroke-width="4"/>
      <rect x="118" y="102" width="56" height="68" rx="8" fill="${bg2}"/>
      <rect x="190" y="108" width="90" height="14" rx="4" fill="${accent}"/>
      <rect x="190" y="134" width="70" height="10" rx="4" fill="#94a3b8"/>
      <rect x="190" y="154" width="52" height="10" rx="4" fill="#94a3b8"/>
    `;
  } else if (iconShape === 'book') {
    shapeSvg = `
      <rect x="115" y="60" width="170" height="185" rx="10" fill="${bg1}" stroke="${accent}" stroke-width="4"/>
      <rect x="115" y="60" width="26" height="185" rx="4" fill="${bg2}"/>
      <rect x="158" y="92" width="102" height="44" rx="6" fill="${accent}" opacity="0.9"/>
      <rect x="225" y="220" width="16" height="40" fill="#ef4444"/>
    `;
  } else {
    shapeSvg = `
      <rect x="120" y="80" width="160" height="140" rx="28" fill="${bg1}" stroke="${accent}" stroke-width="5"/>
      <circle cx="200" cy="150" r="32" fill="${bg2}"/>
    `;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
  </defs>
  <rect width="400" height="300" fill="url(#bg)"/>
  ${shapeSvg}
  <text x="200" y="275" text-anchor="middle" fill="#cbd5e1" font-family="system-ui, sans-serif" font-size="14" font-weight="600">${label}</text>
</svg>`;

  fs.writeFileSync(filePath, svg, 'utf8');
  return { filePath, publicPath: `/uploads/${filename}` };
}

export async function seedIfEmpty(db, uploadsDir) {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM items').get();
  if (countRow && countRow.cnt > 0) return;

  const now = Date.now();
  const hoursAgo = (h) => new Date(now - h * 3600 * 1000).toISOString();

  // Generate sample visual assets
  const imgMacLost = createSampleSvg('seed-macbook-lost.svg', uploadsDir, {
    bg1: '#64748b',
    bg2: '#94a3b8',
    accent: '#38bdf8',
    label: 'MacBook Air 13" (Space Gray)',
    iconShape: 'laptop',
  });
  const imgMacFound = createSampleSvg('seed-macbook-found.svg', uploadsDir, {
    bg1: '#475569',
    bg2: '#94a3b8',
    accent: '#38bdf8',
    label: 'Silver/Gray Laptop w/ Stickers',
    iconShape: 'laptop',
  });
  const imgWallet = createSampleSvg('seed-wallet.svg', uploadsDir, {
    bg1: '#78350f',
    bg2: '#92400e',
    accent: '#d97706',
    label: 'Brown Leather Bifold Wallet',
    iconShape: 'wallet',
  });
  const imgHeadphones = createSampleSvg('seed-sony-headphones.svg', uploadsDir, {
    bg1: '#1e293b',
    bg2: '#334155',
    accent: '#6366f1',
    label: 'Sony WH-1000XM5 Matte Black',
    iconShape: 'headphones',
  });
  const imgBottle = createSampleSvg('seed-hydroflask.svg', uploadsDir, {
    bg1: '#0d9488',
    bg2: '#14b8a6',
    accent: '#f59e0b',
    label: 'Hydro Flask 32oz Teal',
    iconShape: 'bottle',
  });
  const imgIdCard = createSampleSvg('seed-student-id.svg', uploadsDir, {
    bg1: '#1e3a8a',
    bg2: '#60a5fa',
    accent: '#facc15',
    label: 'University ID Card + Navy Lanyard',
    iconShape: 'idcard',
  });
  const imgBook = createSampleSvg('seed-calculus-book.svg', uploadsDir, {
    bg1: '#991b1b',
    bg2: '#dc2626',
    accent: '#fbbf24',
    label: 'Calculus 8th Edition Textbook',
    iconShape: 'book',
  });
  const imgAirpods = createSampleSvg('seed-airpods.svg', uploadsDir, {
    bg1: '#1d4ed8',
    bg2: '#93c5fd',
    accent: '#38bdf8',
    label: 'AirPods Pro in Blue Case',
    iconShape: 'airpods',
  });

  const seedSubmissions = [
    // 1. Found MacBook Air (Campus) - paired below with Lost MacBook Air for immediate Verification demo!
    {
      type: 'found',
      title: 'Apple MacBook Air 13" Space Gray Laptop',
      description: 'Found unattended on a study booth table in Student Union Cafeteria. Has space-themed stickers on the lid and a small scuff on the bottom-left corner.',
      category: 'Electronics',
      brand: 'Apple',
      secretDetails: 'NASA rocket sticker and Saturn sticker on lid; lockscreen wallpaper is snowy mountain peak; engraved initials M.K. on bottom',
      imagePath: imgMacFound.publicPath,
      imageFilePath: imgMacFound.filePath,
      venueType: 'campus',
      locationName: 'Student Union Cafeteria',
      occurredAt: hoursAgo(4),
      reporterName: 'Campus Cafe Staff',
      reporterContact: 'cafe.staff@campus.edu',
    },
    {
      type: 'lost',
      title: 'Lost MacBook Air 13" Space Gray with space stickers',
      description: 'Left my gray Apple MacBook Air near the study tables in Main Library 2F before walking to the Student Union. Has stickers on the cover.',
      category: 'Electronics',
      brand: 'Apple',
      secretDetails: 'NASA rocket sticker; snowy mountain wallpaper',
      imagePath: imgMacLost.publicPath,
      imageFilePath: imgMacLost.filePath,
      venueType: 'campus',
      locationName: 'Main Library 2F',
      occurredAt: hoursAgo(6),
      reporterName: 'Maya Kapoor',
      reporterContact: 'maya.kapoor@campus.edu',
    },
    // 2. Found Sony Headphones at Tech Conference (unmatched open found item ready for 1-click live demo)
    {
      type: 'found',
      title: 'Sony WH-1000XM5 Wireless Headphones (Matte Black)',
      description: 'Turned in after the afternoon AI panel near Main Keynote Stage. Inside a dark fabric carrying pouch with a USB-C cable.',
      category: 'Electronics',
      brand: 'Sony',
      secretDetails: 'Orange zip tie tag inside carrying case; small scratch on right earcup; braided red USB-C cable inside',
      imagePath: imgHeadphones.publicPath,
      imageFilePath: imgHeadphones.filePath,
      venueType: 'event',
      locationName: 'Main Keynote Stage',
      occurredAt: hoursAgo(3),
      reporterName: 'Event Volunteer Sam',
      reporterContact: 'sam.volunteers@techconf.org',
    },
    // 3. Found Student ID Card (Campus)
    {
      type: 'found',
      title: 'University Student ID Card on Navy Lanyard',
      description: 'Found near the entrance steps of Science & Engineering Hall. Card is inside a clear plastic sleeve with a navy lanyard.',
      category: 'Identification Card',
      brand: '',
      secretDetails: 'Name Elena Vance; ID ending 4829; gold star pin attached to navy lanyard',
      imagePath: imgIdCard.publicPath,
      imageFilePath: imgIdCard.filePath,
      venueType: 'campus',
      locationName: 'Science & Engineering Hall',
      occurredAt: hoursAgo(5),
      reporterName: 'Dr. R. Patel',
      reporterContact: 'r.patel@campus.edu',
    },
    // 4. Found Hydro Flask at Airport / Transit Hub
    {
      type: 'found',
      title: 'Hydro Flask 32oz Insulated Water Bottle (Teal)',
      description: 'Left at boarding seats by Terminal A Gate 12. Features a yellow mountain sticker and a slight dent near the bottom base.',
      category: 'Personal Accessory',
      brand: 'Hydro Flask',
      secretDetails: 'Yellow national park mountain sticker; small dent on base; paracord handle with black carabiner',
      imagePath: imgBottle.publicPath,
      imageFilePath: imgBottle.filePath,
      venueType: 'public_space',
      locationName: 'Terminal A Gate 12',
      occurredAt: hoursAgo(7),
      reporterName: 'Gate Agent Morales',
      reporterContact: 'gate12@airport.org',
    },
    // 5. Found Calculus Textbook
    {
      type: 'found',
      title: 'Calculus: Early Transcendentals 8th Edition Textbook',
      description: 'Red hardcover textbook left in Lecture Hall B row 4. Contains handwritten notes and a red ribbon bookmark.',
      category: 'Book',
      brand: '',
      secretDetails: 'Handwritten name Jordan Lee inside front cover; red bookmark on chapter 7 integration',
      imagePath: imgBook.publicPath,
      imageFilePath: imgBook.filePath,
      venueType: 'campus',
      locationName: 'Lecture Hall B',
      occurredAt: hoursAgo(10),
      reporterName: 'TA Chris',
      reporterContact: 'chris.ta@campus.edu',
    },
    // 6. Found Brown Leather Wallet (for wallet matching & recovery demo)
    {
      type: 'found',
      title: 'Brown Leather Bifold Wallet',
      description: 'Found on a bench on the Main Quad. Classic dark brown leather wallet with stitching along the edge.',
      category: 'Wallet',
      brand: 'Fossil',
      secretDetails: 'Metro Transit green card; campus gym pass ending 913; Polaroid photo in inner sleeve',
      imagePath: imgWallet.publicPath,
      imageFilePath: imgWallet.filePath,
      venueType: 'campus',
      locationName: 'Main Quad',
      occurredAt: hoursAgo(8),
      reporterName: 'Security Officer Diaz',
      reporterContact: 'diaz@campus.edu',
    },
    // 7. Lost AirPods Pro (unmatched lost report waiting for a finder!)
    {
      type: 'lost',
      title: 'Apple AirPods Pro in Blue Silicone Case',
      description: 'Dropped my AirPods Pro in a royal blue silicone protective case while walking from Expo Hall Booths to Food Court Pavilion.',
      category: 'Electronics',
      brand: 'Apple',
      secretDetails: 'Engraved initials D.T. inside charging lid; silver carabiner clip on blue case',
      imagePath: imgAirpods.publicPath,
      imageFilePath: imgAirpods.filePath,
      venueType: 'event',
      locationName: 'Expo Hall Booths',
      occurredAt: hoursAgo(2),
      reporterName: 'Devon Taylor',
      reporterContact: 'devon.t@techconf.org',
    },
  ];

  for (const sub of seedSubmissions) {
    await runItemSubmissionWorkflow(db, sub);
  }
}
