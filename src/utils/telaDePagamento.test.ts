import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { telaDePagamento } from './telaDePagamento';

it('reconhece as telas de pagamento', () => {
  for (const p of ['/subscriptions', '/renovar', '/plans', '/bem-vindo']) expect(telaDePagamento(p)).toBe(true);
  for (const p of ['/', '/planos', '/casa', '/chat']) expect(telaDePagamento(p)).toBe(false);
});

it('toda janela automática do Layout respeita quem está pagando', () => {
  const layout = readFileSync('src/components/Layout.tsx', 'utf8');
  for (const janela of ['LancamentoDaCasa', 'CasaAoVivoConvite', 'FirstAccessTutorial', 'ChamadaDaReserva', 'AvaliacaoAoSairDaCasa', 'RadarNightPrompt', 'NotaDoApp', 'WeekendAdventureModal', 'DailyAvailabilityModal', 'OnboardingModal', 'CityRequiredModal', 'PrimeirosPassos']) {
    const antes = layout.slice(0, layout.indexOf(`<${janela} `));
    expect(antes.slice(antes.lastIndexOf('{!pagando')).length, janela).toBeLessThan(420);
  }
});
