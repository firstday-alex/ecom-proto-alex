import express from 'express';
import { renderPreview } from '../render/page.js';

export const preview = express.Router();

// GET /preview?t=<template path>&i=<instance id>   (single section, live content)
preview.get('/', async (req, res) => {
  const t = String(req.query.t || ''), i = String(req.query.i || '');
  if (!t || !i) return res.status(400).send('Need ?t=<template path>&i=<instance id>');
  const { html } = await renderPreview({ items: [{ template_path: t, instance_id: i }] });
  res.type('html').send(html);
});

// POST /preview  {items:[{template_path, instance_id, edits}], title}  → HTML (used by editor/composer)
preview.post('/', express.json({ limit: '2mb' }), async (req, res) => {
  const { html } = await renderPreview(req.body || { items: [] });
  res.type('html').send(html);
});
