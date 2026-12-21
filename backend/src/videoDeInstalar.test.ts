import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import { existsSync, unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { initDb, queryAll, run, type DbHandle } from './db.js';
import { agendarRespostaDaIa, CHAVE_ATIVA } from './supportAi.js';
import { celularNoTexto, comVideoDeInstalar, perguntouDoApp } from './videoDeInstalar.js';

describe('suporte: vídeo de instalar o app', () => {
  it('reconhece a pergunta sobre o app', () => {
    for (const t of ['Existe apo para iphone', 'Tem aplicativo?', 'tem app pra iphone', 'como instalar?', 'não consigo baixar o app', 'Vocês estão na Play Store?', 'qual o link do aplicativo']) {
      expect(perguntouDoApp(t), t).toBe(true);
    }
    for (const t of ['o app travou', 'não consigo postar foto', 'quero cancelar', 'tem algum erro no pagamento', 'já instalei e gostei', 'como baixar minhas fotos', 'tem apoio?']) {
      expect(perguntouDoApp(t), t).toBe(false);
    }
  });

  it('manda o vídeo do celular certo, os dois sem saber qual é, e não repete', () => {
    expect(celularNoTexto('tenho um Samsung')).toBe('android');
    expect(celularNoTexto('iphone ou android?')).toBeNull();
    expect(comVideoDeInstalar('Oi', 'iphone')).toMatch(/instalar-iphone\.mp4$/);
    const dois = comVideoDeInstalar('Oi', null);
    expect(dois).toContain('instalar-iphone.mp4');
    expect(dois).toContain('instalar-android.mp4');
    expect(comVideoDeInstalar(dois, 'iphone')).toBe(dois);
  });

  describe('na conversa', () => {
    let db: DbHandle;
    const dbFile = path.join(process.cwd(), 'data', `test-video-${Date.now()}.sqlite`);
    let pedido: any;
    beforeAll(async () => {
      if (typeof (AbortSignal as any).timeout !== 'function') (AbortSignal as any).timeout = () => new AbortController().signal;
      db = await initDb({ databaseFile: dbFile, migrationsDir: path.join(process.cwd(), 'migrations') });
    }, 90_000);
    afterAll(async () => {
      try { await db.close(); } catch {}
      if (existsSync(dbFile)) unlinkSync(dbFile);
    });
    afterEach(() => vi.unstubAllGlobals());

    const conversar = async (pergunta: string, userAgent: string | null, modo = 'navegador') => {
      vi.stubGlobal('fetch', vi.fn(async (_u: string, init: any) => {
        pedido = JSON.parse(init.body);
        return new Response(JSON.stringify({ choices: [{ message: { content: 'Oi! Claro.' }, finish_reason: 'stop' }] }), { status: 200 });
      }));
      const id = randomUUID();
      const agora = new Date().toISOString();
      await run(db, 'INSERT INTO users (id, email, password_hash, name, created_at) VALUES (?, ?, ?, ?, ?)', [id, `${id}@t.test`, 'x', 'Cliente', agora]);
      if (userAgent) await run(db, "INSERT INTO site_visits (id, user_id, created_at, page_path, origin_type, user_agent, display_mode) VALUES (?, ?, ?, '/', 'direct', ?, ?)", [randomUUID(), id, agora, userAgent, modo]);
      await run(db, 'INSERT INTO promoter_support_messages (id, promoter_user_id, sender_type, sender_id, message, created_at) VALUES (?, ?, ?, ?, ?, ?)', [randomUUID(), id, 'promoter', id, pergunta, agora]);
      agendarRespostaDaIa({ db, apiKey: 'x', getSetting: async (k) => (k === CHAVE_ATIVA ? '1' : null), setSetting: async () => {}, persist: async () => {}, notificarEquipe: async () => {} }, id);
      for (let i = 0; i < 150; i += 1) {
        const r = (await queryAll(db, "SELECT message FROM promoter_support_messages WHERE promoter_user_id = ? AND sender_type = 'admin'", [id])) as any[];
        if (r.length) return String(r[0].message);
        await new Promise((ok) => setTimeout(ok, 100));
      }
      throw new Error('sem resposta');
    };

    it('põe o vídeo mesmo quando a IA esquece, pelo aparelho da pessoa', async () => {
      const r = await conversar('Tem aplicativo?', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)');
      expect(r).toContain('instalar-iphone.mp4');
      expect(r).not.toContain('instalar-android.mp4');
      expect(JSON.stringify(pedido.messages)).toContain('O celular desta pessoa é iPhone');
    }, 30_000);

    // 21/12/2026: a Lola mandava tocar no cadeado do endereço quem usa o app
    // instalado, que não tem barra de endereço.
    it('conta para a IA que a pessoa usa o app instalado no Android', async () => {
      const ua = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36';
      await conversar('Quero ativar a localização', ua, 'app');
      expect(JSON.stringify(pedido.messages)).toContain('Android, pelo app instalado (sem barra de endereço; instalado pelo Chrome)');
      await conversar('Quero ativar a localização', ua);
      expect(JSON.stringify(pedido.messages)).toContain('Android, pelo navegador Chrome');
    }, 60_000);

    it('não põe vídeo em outro assunto', async () => {
      expect(await conversar('Como troco minha senha?', null)).toBe('Oi! Claro.');
    }, 30_000);
  });
});
