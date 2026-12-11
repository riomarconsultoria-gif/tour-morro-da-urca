// Configuração central do ambiente.
// Sistema de coordenadas (metros): origem no centro do piso da sala, y para cima,
// x ao longo da largura (−esquerda / +direita de quem entra), z ao longo da profundidade:
// parede da entrada em z = +profundidade/2, parede da janela em z = −profundidade/2.
// Todas as medidas são estimativas a partir de quadros de vídeo (ver docs/pesquisa-morro-da-urca.md).

const L = 6.9, P = 9.0, H = 3.4;         // largura, profundidade, pé-direito
const zJan = -P / 2, zEnt = P / 2;

export const CONFIG = {
  projeto: {
    titulo: 'Mansão Alvite — Experiência Imersiva',
    assinatura: 'Powered by RIOMAR Immersive',
    selo: 'Simulação preliminar baseada em referências públicas',
    rodape: 'Dimensões estimadas — sujeitas a levantamento técnico presencial',
  },

  ambienteAtual: 'morro-da-urca',
  ambientes: [
    { id: 'morro-da-urca', nome: 'Morro da Urca', status: 'pronto' },
    { id: 'pao-de-acucar', nome: 'Pão de Açúcar', status: 'em-producao' },
    { id: 'guanabara', nome: 'Guanabara', status: 'em-producao' },
  ],

  sala: { largura: L, profundidade: P, peDireito: H, espParedeEntrada: 0.25, espParedeJanela: 0.32 },

  aberturas: {
    entrada: { largura: 2.4, altura: 2.9, centroX: 0, batente: 0.09, guarnicao: 0.16 },
    janela: {
      largura: 3.15, peitoril: 0.45, topo: 2.82, centroX: 0,   // medido na foto 235322 (vidro até 2,35; bandeira até 2,82)
      bandeira: 0.45,            // altura da treliça de arcos
            guarnicao: [0.15, 0.08],   // guarnição escalonada: degrau externo e interno
    },
  },

  acabamentos: {
    rodameio: 0.9, rodape: 0.15, sanca: 0.16,
    grelhaAr: { parede: 'direita', z: zJan + 0.75, y: 3.04, largura: 0.6, altura: 0.18 },
    tomadas: [
      { parede: 'esquerda', z: -1.5 }, { parede: 'esquerda', z: 2.6 },
      { parede: 'direita', z: -1.2 }, { parede: 'direita', z: 2.2 },
      { parede: 'entrada', x: -2.4 },
    ],
  },

  // Pontos de observação (altura dos olhos 1,60 m). yaw em graus; 0 = olhando para a janela (−z).
  alturaOlhos: 1.6,
  pontos: [
    { id: 'entrada', nome: 'Entrada', pos: [0, zEnt - 0.25], yaw: 0 },
    { id: 'centro', nome: 'Centro do salão', pos: [-0.9, 0.4], yaw: -10 },
    { id: 'janela', nome: 'Junto à janela', pos: [2.2, zJan + 2.1], yaw: 155 },
  ],
  pontoInicial: 'centro', // com panoramas, só pontos que têm panorama aparecem (ver main.js)
  // Halls e corredores entram como pontos comuns desta lista (com panorama próprio): o hotspot, a pré-carga,
  // a memória e o fade já valem para eles. Ligação para outro ambiente: só com o percurso confirmado em
  // captura presencial ou planta (docs/navegacao-entre-ambientes.md); hoje a troca de ambiente é pelo menu.

  // Cotas predefinidas, por categoria. de/ate em metros; "lado" desloca o rótulo para fora da linha.
  cotas: {
    ambiente: [
      { rotulo: 'Largura', de: [-L / 2, 0.02, zEnt - 0.6], ate: [L / 2, 0.02, zEnt - 0.6] },
      { rotulo: 'Profundidade', de: [-L / 2 + 0.35, 0.02, zEnt], ate: [-L / 2 + 0.35, 0.02, zJan] },
      { rotulo: 'Pé-direito', de: [-L / 2 + 0.05, 0, zJan + 0.05], ate: [-L / 2 + 0.05, H, zJan + 0.05] },
    ],
    aberturas: [
      { rotulo: 'Vão da porta', de: [-1.2, 2.95, zEnt - 0.02], ate: [1.2, 2.95, zEnt - 0.02] },
      { rotulo: 'Altura da porta', de: [1.32, 0, zEnt - 0.02], ate: [1.32, 2.9, zEnt - 0.02] },
      { rotulo: 'Largura da janela', de: [-1.575, 2.95, zJan + 0.04], ate: [1.575, 2.95, zJan + 0.04] },
      { rotulo: 'Peitoril', de: [-1.95, 0, zJan + 0.04], ate: [-1.95, 0.45, zJan + 0.04] },
      { rotulo: 'Topo da janela', de: [1.95, 0, zJan + 0.04], ate: [1.95, 2.82, zJan + 0.04] },
    ],
    areasLivres: [
      { rotulo: 'Livre: mesa de doces → entrada', de: [0.6, 0.02, zJan + 1.35], ate: [0.6, 0.02, zEnt] },
      { rotulo: 'Livre lateral (esq.)', de: [-L / 2, 0.02, zJan + 0.95], ate: [-1.2, 0.02, zJan + 0.95] },
      { rotulo: 'Livre lateral (dir.)', de: [1.2, 0.02, zJan + 0.95], ate: [L / 2, 0.02, zJan + 0.95] },
    ],
  },

  // Decoração baseada no vídeo "Decoração de casamento" (0:30–0:35). Posições em metros.
  decoracao: {
    mesaDoces: { pos: [0, zJan + 0.95], comp: 2.4, prof: 0.8, alt: 0.9 },
    bolo: { andares: 4, raios: [0.2, 0.165, 0.13, 0.1], alturaAndar: 0.17 },
    mesasLaterais: [
      { pos: [-1.95, zJan + 1.35], raio: 0.42, alt: 0.76 },
      { pos: [1.95, zJan + 1.35], raio: 0.42, alt: 0.76 },
    ],
    palmeiras: [ { pos: [-2.25, zJan + 0.45] }, { pos: [2.25, zJan + 0.45] } ],
    tapete: { pos: [0, zJan + 2.4], comp: 4.6, prof: 3.6 },
    cascata: { lado: 'esquerda' },
  },

  // Camada métrica invisível usada na medição livre (raycast). Trocar por LiDAR: source 'glb'.
  camadaMetrica: {
    source: 'procedural',        // 'procedural' | 'glb'
    url: '',                     // ex.: 'assets/lidar/morro-da-urca.glb' (Polycam, metros)
    escala: 1,
    rotacao: [0, 0, 0],          // graus, ordem XYZ
    offset: [0, 0, 0],           // metros, aplicado depois da rotação
  },

  // Panoramas equirretangulares (2:1) por ponto e configuração. Vazios até as capturas reais.
  // yaw (graus) gira a esfera para alinhar o norte da câmera 360° com o modelo (centro da imagem = −z).
  panoramas: {
    // entrada e janela: 4K reduzidos do 8K (sem render extra); centro: 4K renderizado direto (rodada 3)
    entrada: { vazio: 'panoramas/morro-da-urca/entrada-vazio-4k.jpg', decorado: 'panoramas/morro-da-urca/entrada-decorado-4k.jpg',
      vazio8k: 'panoramas/morro-da-urca/entrada-vazio-8k.jpg', decorado8k: 'panoramas/morro-da-urca/entrada-decorado-8k.jpg', yaw: 0 },
    // teste 4K (rodada 2): Blender Cycles no ponto 'centro', olhos a 1,60 m. 8K só após aprovação.
    // vazio/decorado = 4K (todo aparelho); vazio8k/decorado8k = 8K, usados só onde o aparelho comporta (main.js)
    centro: { vazio: 'panoramas/morro-da-urca/centro-vazio-4k.jpg', decorado: 'panoramas/morro-da-urca/centro-decorado-4k.jpg',
      vazio8k: 'panoramas/morro-da-urca/centro-vazio-8k.jpg', decorado8k: 'panoramas/morro-da-urca/centro-decorado-8k.jpg', yaw: 0 },
    janela: { vazio: 'panoramas/morro-da-urca/janela-vazio-4k.jpg', decorado: 'panoramas/morro-da-urca/janela-decorado-4k.jpg',
      vazio8k: 'panoramas/morro-da-urca/janela-vazio-8k.jpg', decorado8k: 'panoramas/morro-da-urca/janela-decorado-8k.jpg', yaw: 0 },
  },

  // Sol: direção de onde vem a luz (azimute em graus a partir de −z, elevação em graus).
  sol: { azimute: 205, elevacao: 56, intensidade: 9 }, // atrás da casa, como nas fotos: sem mancha de sol no salão
};
