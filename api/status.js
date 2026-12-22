export default function handler(req, res) {
  res.setHeader?.('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(405).json({ error: 'GET required' });
  }
  const aiEnabled = Boolean(process.env.GEMINI_API_KEY);
  return res.status(200).json({ aiEnabled, mode: aiEnabled ? 'ai' : 'scripted' });
}
