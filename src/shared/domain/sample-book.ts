import type { BookRecord, ChapterRecord } from './book.js';

export const SAMPLE_BOOK_ID = 'sample-dom-casmurro';

export const SAMPLE_BOOK: BookRecord = {
  id: SAMPLE_BOOK_ID,
  ownerId: 'demo',
  title: 'Dom Casmurro (Trecho Demonstrativo)',
  author: 'Machado de Assis',
  sourceFormat: 'epub',
  language: 'pt-BR',
  chapterCount: 2,
  totalSegments: 8,
  totalWords: 318,
  coverHue: 22,
  currentChapterIndex: 0,
  currentSegmentIndex: 0,
  playbackRate: 1.0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

export const SAMPLE_CHAPTERS: ChapterRecord[] = [
  {
    id: `${SAMPLE_BOOK_ID}-ch-0`,
    ownerId: 'demo',
    bookId: SAMPLE_BOOK_ID,
    index: 0,
    title: 'Capítulo I — Do Título',
    directed: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    segments: [
      {
        id: 'ch0-seg0',
        speaker: 'narrator',
        styleHint: 'Tom reflexivo, cadência pausada e íntima, como quem conta uma memória antiga.',
        pauseAfterMs: 420,
        text: 'Uma noite destas, vindo da cidade para o Engenho Novo, encontrei no trem da Central um rapaz aqui do bairro, que eu conheço de vista e de chapéu.',
      },
      {
        id: 'ch0-seg1',
        speaker: 'narrator',
        styleHint: 'Levemente irônico e conversacional, ritmo fluido.',
        pauseAfterMs: 360,
        text: 'Cumprimentou-me, sentou-se ao pé de mim, falou da lua e dos ministros, e acabou recitando-me versos. A viagem era curta, e os versos pode ser que não fossem inteiramente maus.',
      },
      {
        id: 'ch0-seg2',
        speaker: 'narrator',
        styleHint: 'Bem-humorado, destacando a pequena confissão de ter cochilado.',
        pauseAfterMs: 420,
        text: 'Sucedeu, porém, que, como eu estava cansado, fechei os olhos três ou quatro vezes; tanto bastou para que ele interrompesse a leitura e metesse os versos no bolso.',
      },
      {
        id: 'ch0-seg3',
        speaker: 'dialogue',
        speakerName: 'Bento',
        styleHint: 'Voz educada, um pouco constrangida ao acordar do cochilo.',
        pauseAfterMs: 350,
        text: '— Continue — disse eu acordando.',
      },
      {
        id: 'ch0-seg4',
        speaker: 'dialogue',
        speakerName: 'Poeta',
        styleHint: 'Tom seco, levemente ofendido e curto.',
        pauseAfterMs: 480,
        text: '— Já acabei — murmurou ele. — São muito bonitos.',
      },
    ],
  },
  {
    id: `${SAMPLE_BOOK_ID}-ch-1`,
    ownerId: 'demo',
    bookId: SAMPLE_BOOK_ID,
    index: 1,
    title: 'Capítulo II — Do Livro',
    directed: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    segments: [
      {
        id: 'ch1-seg0',
        speaker: 'narrator',
        styleHint: 'Calmo, melancólico e contemplativo.',
        pauseAfterMs: 400,
        text: 'Agora que expliquei o título, passo a escrever o livro. Antes disso, porém, digamos os motivos que me põem a pena na mão.',
      },
      {
        id: 'ch1-seg1',
        speaker: 'narrator',
        styleHint: 'Nostálgico, saboreando as lembranças da casa antiga.',
        pauseAfterMs: 420,
        text: 'O meu fim evidente era atar as duas pontas da vida, e restaurar na velhice a adolescência. Pois, senhor, não consegui recompor o que foi nem o que fui.',
      },
      {
        id: 'ch1-seg2',
        speaker: 'narrator',
        styleHint: 'Grave e conclusivo, desacelerando suavemente no final da frase.',
        pauseAfterMs: 500,
        text: 'Em tudo, se o rosto é igual, a fisionomia é diferente. Se só me faltassem os outros, vá; um homem consola-se mais ou menos das pessoas que perde; mais falto eu mesmo, e esta lacuna é tudo.',
      },
    ],
  },
];
