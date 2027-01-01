/**
 * Monta o "Pix copia e cola" (o mesmo texto do QR Code) para o dono pagar um
 * promotor: chave e valor já vão preenchidos no app do banco.
 * Padrão BR Code do Banco Central (EMV, QR estático).
 */
export type TipoDeChave = 'cpf' | 'cnpj' | 'celular' | 'email' | 'aleatoria';
export type ChaveLida = {
  tipo: TipoDeChave;
  /** Como o banco espera receber (celular com +55, CPF só números...). */
  chave: string;
  /** Preenchida quando os 11 números servem tanto para CPF quanto para celular. */
  alternativa?: { tipo: TipoDeChave; chave: string };
};

export const NOME_DO_TIPO: Record<TipoDeChave, string> = {
  cpf: 'CPF', cnpj: 'CNPJ', celular: 'Celular', email: 'E-mail', aleatoria: 'Chave aleatória',
};

const digitoVerificador = (numeros: string, pesos: number[]) => {
  const resto = pesos.reduce((soma, peso, i) => soma + Number(numeros[i]) * peso, 0) % 11;
  return resto < 2 ? 0 : 11 - resto;
};

export function cpfValido(d: string): boolean {
  if (!/^\d{11}$/.test(d) || /^(\d)\1+$/.test(d)) return false;
  return digitoVerificador(d, [10, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[9])
    && digitoVerificador(d, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[10]);
}

export function cnpjValido(d: string): boolean {
  if (!/^\d{14}$/.test(d) || /^(\d)\1+$/.test(d)) return false;
  const pesos = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  return digitoVerificador(d, pesos.slice(1)) === Number(d[12]) && digitoVerificador(d, pesos) === Number(d[13]);
}

// Celular brasileiro: DDD que existe + 9 + 8 números.
const celularValido = (d: string) => /^(1[1-9]|2[12478]|3[1-578]|4[1-9]|5[1345]|6[1-9]|7[134579]|8[1-9]|9[1-9])9\d{8}$/.test(d);

/** Lê a chave como a pessoa digitou. null = não parece uma chave Pix válida. */
export function lerChavePix(digitada: string, whatsapp?: string | null): ChaveLida | null {
  const texto = String(digitada || '').trim();
  if (texto.includes('@')) {
    const email = texto.toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 77 ? { tipo: 'email', chave: email } : null;
  }
  const hex = texto.replace(/-/g, '').toLowerCase();
  if (/^[0-9a-f]{32}$/.test(hex)) {
    return { tipo: 'aleatoria', chave: hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5') };
  }
  // Só números com a pontuação de costume; qualquer letra é chave digitada errado.
  if (!/^[\d\s().+/-]+$/.test(texto)) return null;
  const d = texto.replace(/\D/g, '');
  const celular = (n: string): ChaveLida => ({ tipo: 'celular', chave: `+55${n}` });
  if (d.length === 13 && d.startsWith('55') && celularValido(d.slice(2))) return celular(d.slice(2));
  if (texto.startsWith('+')) return null;
  if (d.length === 14) return cnpjValido(d) ? { tipo: 'cnpj', chave: d } : null;
  if (d.length !== 11) return null;

  const cpf: ChaveLida = { tipo: 'cpf', chave: d };
  // Escrito como 000.000.000-00 só pode ser CPF.
  if (/^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(texto)) return cpfValido(d) ? cpf : null;
  if (!cpfValido(d)) return celularValido(d) ? celular(d) : null;
  if (!celularValido(d)) return cpf;
  // Serve para os dois. Se é igual ao WhatsApp cadastrado, quase certo que é celular.
  const zap = String(whatsapp || '').replace(/\D/g, '');
  return zap.slice(-11) === d ? { ...celular(d), alternativa: cpf } : { ...cpf, alternativa: celular(d) };
}

const campo = (id: string, valor: string) => `${id}${String(valor.length).padStart(2, '0')}${valor}`;

export function crc16(texto: string): string {
  let crc = 0xffff;
  for (const letra of texto) {
    crc ^= letra.charCodeAt(0) << 8;
    for (let i = 0; i < 8; i += 1) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function montarCodigoPix({ chave, nome, centavos }: { chave: string; nome: string; centavos: number }): string {
  // O padrão só aceita letras simples; o banco mostra o nome real pela chave.
  const nomeSimples = nome.normalize('NFD').replace(/[^A-Za-z0-9 ]/g, '').replace(/\s+/g, ' ').trim().slice(0, 25).trim() || 'PROMOTOR';
  const semCrc = [
    campo('00', '01'),
    campo('26', campo('00', 'br.gov.bcb.pix') + campo('01', chave)),
    campo('52', '0000'),
    campo('53', '986'),
    campo('54', (centavos / 100).toFixed(2)),
    campo('58', 'BR'),
    campo('59', nomeSimples.toUpperCase()),
    campo('60', 'BRASIL'),
    campo('62', campo('05', '***')),
    '6304',
  ].join('');
  return semCrc + crc16(semCrc);
}
