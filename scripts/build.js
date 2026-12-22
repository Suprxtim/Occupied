import { access } from 'node:fs/promises';
for (const file of ['public/index.html','public/style.css','public/app.js','public/game.js','public/network.js','api/negotiate.js']) await access(file);
console.log('Static frontend and serverless function ready. No compilation or dependencies required.');
