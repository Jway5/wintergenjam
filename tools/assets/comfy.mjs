// Minimal client for a local ComfyUI server (API format prompts).
//   COMFY=http://127.0.0.1:8197 by default.
import fs from 'node:fs';
import path from 'node:path';

export const COMFY = process.env.COMFY || 'http://127.0.0.1:8197';

export async function upload(file, name = path.basename(file)) {
  const form = new FormData();
  form.append('image', new Blob([fs.readFileSync(file)]), name);
  form.append('overwrite', 'true');
  const r = await fetch(COMFY + '/upload/image', { method: 'POST', body: form });
  if (!r.ok) throw new Error('upload failed: ' + r.status + ' ' + (await r.text()));
  return (await r.json()).name;
}

// Queue a prompt and wait until it is done. Returns the history entry's outputs.
export async function run(prompt, { label = '', timeout = 3600e3 } = {}) {
  const r = await fetch(COMFY + '/prompt', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt, client_id: 'packandroll' }) });
  const j = await r.json();
  if (!r.ok || j.error || (j.node_errors && Object.keys(j.node_errors).length)) throw new Error('prompt rejected: ' + JSON.stringify(j.error || j.node_errors || j).slice(0, 2000));
  const id = j.prompt_id, t0 = Date.now();
  for (;;) {
    await new Promise((res) => setTimeout(res, 1500));
    const h = await (await fetch(COMFY + '/history/' + id)).json();
    const e = h[id];
    if (e && e.status && e.status.completed) return e.outputs;
    if (e && e.status && e.status.status_str === 'error') {
      const msg = (e.status.messages || []).filter((m) => m[0] === 'execution_error').map((m) => `${m[1].node_type}: ${m[1].exception_message}`).join(' | ');
      throw new Error(`${label} failed: ${msg || JSON.stringify(e.status).slice(0, 1500)}`);
    }
    if (Date.now() - t0 > timeout) throw new Error(label + ' timed out');
  }
}

// Download one output file ({filename, subfolder, type}) to dest.
export async function fetchOutput(o, dest) {
  const q = new URLSearchParams({ filename: o.filename, subfolder: o.subfolder || '', type: o.type || 'output' });
  const r = await fetch(COMFY + '/view?' + q);
  if (!r.ok) throw new Error('download failed: ' + r.status);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
  return dest;
}

// All files listed in an outputs object, whatever key the node used (images, 3d, ...).
export function files(outputs) {
  const out = [];
  for (const [node, o] of Object.entries(outputs || {})) {
    for (const v of Object.values(o)) if (Array.isArray(v)) for (const f of v) if (f && f.filename) out.push({ node, ...f });
  }
  return out;
}

export async function free() {
  await fetch(COMFY + '/free', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ unload_models: true, free_memory: true }) });
}
