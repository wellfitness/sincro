import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const codigo = readFileSync('stepmania-web/js/luchar-detector.worker.js', 'utf8');

describe('el detector de Luchar no envía nada fuera', () => {
  it('rechaza las estadísticas de MediaPipe y deja cargar sus archivos', async () => {
    const pedidas = [], location = new URL('https://sincro.test/stepmania-web/js/luchar-detector.worker.js');
    const self = { location, fetch: async (r) => { pedidas.push(String(r.url ?? r)); } };
    vm.runInNewContext(codigo, { self, URL, TypeError, Promise, XMLHttpRequest: class { open() {} }, importScripts: () => {} });
    await expect(self.fetch('https://odml.pa.googleapis.com/v1/log', { method: 'POST' })).rejects.toThrow();
    await expect(self.fetch({ url: 'https://odml.pa.googleapis.com/v1/log' })).rejects.toThrow();
    await self.fetch('luchar-lib/pose_landmarker_lite.task');
    expect(pedidas).toEqual(['luchar-lib/pose_landmarker_lite.task']);
  });
  it('también bloquea XMLHttpRequest fuera del origen', () => {
    const abiertas = [];
    class XHR { open(metodo, url) { abiertas.push(String(url)); } }
    const self = { location: new URL('https://sincro.test/stepmania-web/js/luchar-detector.worker.js'), fetch: async () => {} };
    vm.runInNewContext(codigo, { self, URL, TypeError, Promise, XMLHttpRequest: XHR, importScripts: () => {} });
    const x = new XHR();
    expect(() => x.open('GET', 'https://odml.pa.googleapis.com/v1/log')).toThrow();
    x.open('GET', 'luchar-lib/wasm/vision_wasm_internal.wasm');
    expect(abiertas).toEqual(['luchar-lib/wasm/vision_wasm_internal.wasm']);
  });
  it('carga MediaPipe desde luchar-lib', () => {
    expect(codigo).toContain("importScripts('luchar-lib/vision_bundle.js')");
    expect(codigo).toContain("new URL('luchar-lib/', self.location.href)");
  });
});
