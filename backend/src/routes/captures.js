const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const Capture = require('../models/Capture');
const { protect, adminOnly } = require('../middleware/auth');
const { decodeFromPngBuffer } = require('../utils/steganography');

const router = express.Router();

const uploadDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${unique}.png`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'image/png' || file.originalname.toLowerCase().endsWith('.png')) {
      cb(null, true);
    } else {
      cb(new Error('Only PNG images are allowed (required for steganography)'));
    }
  },
});

/** Admin only: default steganography password applied to all user images */
router.get('/stego-config', protect, adminOnly, (_req, res) => {
  res.json({
    password: process.env.STEGO_PASSWORD || 'gps-stego-key',
    note: 'This default password is applied automatically to every user capture.',
  });
});

/** User: upload stego image with GPS metadata */
router.post('/', protect, upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'Image file is required' });
    }

    const latitude = req.body.latitude !== undefined ? Number(req.body.latitude) : undefined;
    const longitude = req.body.longitude !== undefined ? Number(req.body.longitude) : undefined;
    const accuracy = req.body.accuracy !== undefined ? Number(req.body.accuracy) : undefined;
    const capturedAt = req.body.capturedAt ? new Date(req.body.capturedAt) : new Date();
    const note = req.body.note || '';

    const capture = await Capture.create({
      user: req.user._id,
      imagePath: req.file.filename,
      originalName: req.file.originalname,
      latitude,
      longitude,
      accuracy,
      capturedAt,
      note,
      hasStego: true,
    });

    res.status(201).json({
      message: 'Capture uploaded successfully',
      capture: {
        id: capture._id,
        imageUrl: `/uploads/${capture.imagePath}`,
        latitude: capture.latitude,
        longitude: capture.longitude,
        accuracy: capture.accuracy,
        capturedAt: capture.capturedAt,
        createdAt: capture.createdAt,
        note: capture.note,
      },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

/** User: list own captures */
router.get('/mine', protect, async (req, res) => {
  try {
    const captures = await Capture.find({ user: req.user._id })
      .sort({ capturedAt: -1 })
      .lean();

    res.json({
      captures: captures.map((c) => ({
        id: c._id,
        imageUrl: `/uploads/${c.imagePath}`,
        latitude: c.latitude,
        longitude: c.longitude,
        accuracy: c.accuracy,
        capturedAt: c.capturedAt,
        createdAt: c.createdAt,
        note: c.note,
      })),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

/** Admin: list all captures with user info */
router.get('/all', protect, adminOnly, async (req, res) => {
  try {
    const captures = await Capture.find()
      .populate('user', 'name email')
      .sort({ capturedAt: -1 })
      .lean();

    res.json({
      captures: captures.map((c) => ({
        id: c._id,
        imageUrl: `/uploads/${c.imagePath}`,
        latitude: c.latitude,
        longitude: c.longitude,
        accuracy: c.accuracy,
        capturedAt: c.capturedAt,
        createdAt: c.createdAt,
        note: c.note,
        hasStego: c.hasStego,
        user: c.user
          ? { id: c.user._id, name: c.user.name, email: c.user.email }
          : null,
      })),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

/** Admin: decode steganography from a capture using password */
router.post('/:id/decode', protect, adminOnly, async (req, res) => {
  try {
    const password = req.body.password || process.env.STEGO_PASSWORD || 'gps-stego-key';
    if (!password) {
      return res.status(400).json({ message: 'Steganography password is required' });
    }

    const capture = await Capture.findById(req.params.id).populate('user', 'name email');
    if (!capture) {
      return res.status(404).json({ message: 'Capture not found' });
    }

    const filePath = path.join(uploadDir, capture.imagePath);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'Image file missing on server' });
    }

    const buffer = fs.readFileSync(filePath);
    const payload = decodeFromPngBuffer(buffer, password);

    const capturedAt = payload.capturedAt ? new Date(payload.capturedAt) : capture.capturedAt;
    const now = new Date();
    const timespanMs = now - capturedAt;
    const timespan = formatTimespan(timespanMs);

    res.json({
      decoded: {
        latitude: payload.latitude,
        longitude: payload.longitude,
        accuracy: payload.accuracy,
        capturedAt,
        userId: payload.userId,
        note: payload.note,
      },
      timespan: {
        milliseconds: timespanMs,
        human: timespan,
        from: capturedAt,
        to: now,
      },
      stored: {
        latitude: capture.latitude,
        longitude: capture.longitude,
        capturedAt: capture.capturedAt,
      },
      user: capture.user
        ? { id: capture.user._id, name: capture.user.name, email: capture.user.email }
        : null,
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

/** Admin: decode an uploaded PNG directly (ad-hoc check) */
router.post('/decode-file', protect, adminOnly, upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'Image file is required' });
    }
    const password = req.body.password || process.env.STEGO_PASSWORD || 'gps-stego-key';
    if (!password) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ message: 'Steganography password is required' });
    }

    const buffer = fs.readFileSync(req.file.path);
    const payload = decodeFromPngBuffer(buffer, password);
    fs.unlinkSync(req.file.path);

    const capturedAt = payload.capturedAt ? new Date(payload.capturedAt) : null;
    const now = new Date();
    const timespanMs = capturedAt ? now - capturedAt : null;

    res.json({
      decoded: payload,
      timespan: capturedAt
        ? {
            milliseconds: timespanMs,
            human: formatTimespan(timespanMs),
            from: capturedAt,
            to: now,
          }
        : null,
    });
  } catch (err) {
    if (req.file?.path && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    res.status(400).json({ message: err.message });
  }
});

function formatTimespan(ms) {
  if (ms < 0) ms = 0;
  const sec = Math.floor(ms / 1000);
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const minutes = Math.floor((sec % 3600) / 60);
  const seconds = sec % 60;
  const parts = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);
  parts.push(`${seconds}s`);
  return parts.join(' ');
}

module.exports = router;
