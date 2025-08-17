// index.js
import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import { GoogleGenerativeAI } from '@google/generative-ai';

const app = express();
app.use(express.json());

// ---------- Gemini setup ----------
const API_KEY = process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY;
if (!API_KEY) {
  console.warn('⚠️  GOOGLE_API_KEY/GEMINI_API_KEY belum di-set di .env');
}
const genAI = new GoogleGenerativeAI(API_KEY);
// Model multimodal yang support text+image+audio+doc
const GEMINI_MODEL = 'gemini-1.5-flash';

// ---------- Multer setup (pakai memoryStorage) ----------
const memoryStorage = multer.memoryStorage();

const uploadImage = multer({
  storage: memoryStorage,
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) return cb(null, true);
    cb(new Error('Only image files are allowed'), false);
  },
  limits: { fileSize: 25 * 1024 * 1024 }, // 25 MB
});

const uploadAudio = multer({
  storage: memoryStorage,
  fileFilter: (req, file, cb) => {
    const okTypes = new Set([
      'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav',
      'audio/m4a', 'audio/mp4', 'audio/aac', 'audio/webm'
    ]);
    if (okTypes.has(file.mimetype)) return cb(null, true);
    cb(new Error('Only audio files are allowed (.mp3, .wav, .m4a, .webm, .aac)'), false);
  },
  limits: { fileSize: 25 * 1024 * 1024 },
});

const uploadDocument = multer({
  storage: memoryStorage,
  fileFilter: (req, file, cb) => {
    const okTypes = new Set([
      'application/pdf',
      'text/plain',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document' // .docx
    ]);
    if (okTypes.has(file.mimetype)) return cb(null, true);
    cb(new Error('Only PDF, TXT, DOCX are allowed'), false);
  },
  limits: { fileSize: 25 * 1024 * 1024 },
});

// ---------- Helper: panggil model & ambil text ----------
function getModel() {
  return genAI.getGenerativeModel({ model: GEMINI_MODEL });
}
function b64(file) {
  return file.buffer.toString('base64');
}

// ---------- 1) Generate TEXT ----------
app.post('/generate-text', async (req, res) => {
  try {
    const { prompt } = req.body;
    if (!prompt) return res.status(400).json({ error: 'Prompt is required' });

    const model = getModel();
    const result = await model.generateContent(prompt);
    const text = result.response?.text?.() ?? 'No response text available.';

    res.json({ result: text });
  } catch (err) {
    console.error('Generate Text Error:', err);
    res.status(500).json({ error: `Failed to generate text: ${err.message}` });
  }
});

// ---------- 2) Generate FROM IMAGE ----------
app.post('/generate-from-image', uploadImage.single('image'), async (req, res) => {
  try {
    const { prompt = 'Deskripsikan gambar ini secara singkat.' } = req.body;
    if (!req.file) return res.status(400).json({ error: 'Image file is required' });

    const parts = [
      { text: prompt },
      { inlineData: { mimeType: req.file.mimetype, data: b64(req.file) } },
    ];

    const model = getModel();
    const result = await model.generateContent({ contents: [{ role: 'user', parts }] });
    const text = result.response?.text?.() ?? 'No response text available.';

    res.json({ result: text });
  } catch (err) {
    console.error('Generate From Image Error:', err);
    res.status(500).json({ error: `Failed to generate image description: ${err.message}` });
  }
});

// ---------- 3) Transcribe / Summarize FROM AUDIO ----------
app.post('/generate-from-audio', uploadAudio.single('audio'), async (req, res) => {
  try {
    const { prompt = 'Transkrip dan ringkas isi audio berikut.' } = req.body;
    if (!req.file) return res.status(400).json({ error: 'Audio file is required' });

    const parts = [
      { text: prompt },
      { inlineData: { mimeType: req.file.mimetype, data: b64(req.file) } },
    ];

    const model = getModel();
    const result = await model.generateContent({ contents: [{ role: 'user', parts }] });
    const text = result.response?.text?.() ?? 'No response text available.';

    res.json({ result: text });
  } catch (err) {
    console.error('Generate From Audio Error:', err);
    // Kalau fileFilter menolak tipe file, Multer melempar Error biasa → balas 415
    if (/Only audio files/.test(err.message)) {
      return res.status(415).json({ error: err.message });
    }
    res.status(500).json({ error: `Failed to process audio: ${err.message}` });
  }
});

// ---------- 4) Summarize / Analyse FROM DOCUMENT ----------
app.post('/generate-from-document', uploadDocument.single('document'), async (req, res) => {
  try {
    const { prompt = 'Ringkas dokumen berikut secara poin-poin.' } = req.body;
    if (!req.file) return res.status(400).json({ error: 'Document file is required' });

    const parts = [
      { text: prompt },
      { inlineData: { mimeType: req.file.mimetype, data: b64(req.file) } },
    ];

    const model = getModel();
    const result = await model.generateContent({ contents: [{ role: 'user', parts }] });
    const text = result.response?.text?.() ?? 'No response text available.';

    res.json({ result: text });
  } catch (err) {
    console.error('Generate From Document Error:', err);
    if (/Only PDF, TXT, DOCX/.test(err.message)) {
      return res.status(415).json({ error: err.message });
    }
    res.status(500).json({ error: `Failed to process document: ${err.message}` });
  }
});

// ---------- Health ----------
app.get('/', (req, res) => {
  res.send('Gemini API is running. Endpoints: /generate-text, /generate-from-image, /generate-from-audio, /generate-from-document');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`✅ Server running on http://localhost:${PORT}`));
