export interface WorldStats {
  tracks: number;
  bridges: number;
  roads: number;
  roadBridges: number;
  streams: number;
  trees: number;
  lanterns: number;
  cottages: number;
  lavender: number;
  footbridges: number;
  windmills: number;
  waterwheels: number;
  details: number;
  desertFlora: number;
  desertStructures: number;
  oasis: number;
  carsActive: boolean;
  stations: {
    tea_house: boolean;
    bakery: boolean;
    greenhouse: boolean;
    observatory: boolean;
    train_station: boolean;
  };
  isTwilight: boolean;
  shinkansenActive?: boolean;
}

export interface PostcardDef {
  id: string;
  title: string;
  sender: string;
  message: string;
  hint: string;
  check: (stats: WorldStats) => boolean;
}

export const POSTCARDS: PostcardDef[] = [
  {
    id: 'first_bridge',
    title: 'Sobre as Águas do Vale',
    sender: 'Maquinista Theo',
    message: 'O som dos dormentes sobre a ponte de madeira deixa qualquer viagem mais leve.',
    hint: 'Construa uma ponte de trilho sobre o riacho.',
    check: (s) => s.bridges >= 1,
  },
  {
    id: 'tea_time',
    title: 'Chá das Cinco na Casa de Chá',
    sender: 'Clara, da Casa de Chá',
    message: 'O trem parou bem na hora do chá de camomila. Os passageiros adoraram o jardim!',
    hint: 'Coloque uma Casa de Chá ao lado de um trilho.',
    check: (s) => s.stations.tea_house,
  },
  {
    id: 'bakery_aroma',
    title: 'Aroma de Pão Quentinho',
    sender: 'Padeiro Bento',
    message: 'Com tantas árvores ao redor, o vento traz cheirinho de pão assando até os trilhos.',
    hint: 'Tenha uma Padaria e pelo menos 5 árvores no vale.',
    check: (s) => s.stations.bakery && s.trees >= 5,
  },
  {
    id: 'starry_hill',
    title: 'Noite no Observatório',
    sender: 'Astrônoma Lina',
    message: 'No crepúsculo, as lanternas e estrelas parecem guiar o trenzinho pela colina.',
    hint: 'Construa um Observatório e ative o Crepúsculo ou acenda 2 lanternas.',
    check: (s) => s.stations.observatory && (s.isTwilight || s.lanterns >= 2),
  },
  {
    id: 'village_warmth',
    title: 'Vila Iluminada',
    sender: 'Vizinhos do Vale',
    message: 'Nossas casinhas ganharam vida com a luz quente das lanternas na calçada.',
    hint: 'Construa 2 Casas e 3 Lanternas no vale.',
    check: (s) => s.cottages >= 2 && s.lanterns >= 3,
  },
  {
    id: 'grand_scenic',
    title: 'Rota Cênica Completa',
    sender: 'Clube Ferroviário',
    message: 'Este vale virou a maquete ferroviária mais aconchegante da região!',
    hint: 'Construa pelo menos 16 trilhos, 8 árvores, 2 construções e 2 lanternas no vale.',
    check: (s) => s.tracks >= 16 && s.trees >= 8 && s.cottages + s.desertStructures >= 2 && s.lanterns >= 2,
  },
  {
    id: 'shinkansen_legend',
    title: 'A Lenda do Vale',
    sender: 'Inspetor Ren',
    message: 'Você descobriu o Expresso Shinkansen escondido! Silencioso, veloz e cheio de charme.',
    hint: 'Dizem que puxar a corda do apito cinco vezes desperta um segredo nos trilhos...',
    check: (s) => Boolean(s.shinkansenActive),
  },
  {
    id: 'sunday_drive',
    title: 'Passeio de Domingo',
    sender: 'Motorista Arthur',
    message: 'Rodar devagar pelas estradinhas vendo o trem cruzar a cancela é pura paz!',
    hint: 'Construa pelo menos 6 trechos de estrada com os carros antigos ativos.',
    check: (s) => s.roads >= 6 && s.carsActive,
  },
  {
    id: 'lavender_breeze',
    title: 'Brisa de Lavanda',
    sender: 'Florista Amélie',
    message: 'O perfume lilás dos campos floridos invadiu toda a plataforma da estação!',
    hint: 'Plante pelo menos 3 Campos de Lavanda (ou combine 1 Campo de Lavanda com a Estufa).',
    check: (s) => s.lavender >= 3 || (s.lavender >= 1 && s.stations.greenhouse),
  },
  {
    id: 'footbridge_stroll',
    title: 'Travessia sobre o Riacho',
    sender: 'Viajante Sofia',
    message: 'Cruzar a pontezinha rústica de madeira ao entardecer virou meu caminho favorito.',
    hint: 'Coloque uma Ponte de Pedestres sobre a água.',
    check: (s) => s.footbridges >= 1,
  },
  {
    id: 'oasis_shade',
    title: 'Sombras do Oásis',
    sender: 'Botânico Caio',
    message: 'Entre cactos floridos e palmeiras frescas, o pequeno lago turquesa virou parada obrigatória!',
    hint: 'Plante um Oásis e pelo menos 2 Cactos ou Arbustos Secos.',
    check: (s) => s.oasis >= 1 && s.desertFlora >= 2,
  },
  {
    id: 'stream_serenity',
    title: 'Canto das Águas',
    sender: 'Pescador Tomás',
    message: 'O novo riacho deu uma paz sem igual às margens do vale.',
    hint: 'Pinte pelo menos 3 tiles de Riacho ou Lagoa.',
    check: (s) => s.streams >= 3,
  },
  {
    id: 'kinetic_charm',
    title: 'Vento e Água em Movimento',
    sender: 'Moleiro Heitor',
    message: 'As pás do moinho e a roda d’água girando juntas deram alma própria ao diorama!',
    hint: 'Coloque 1 Moinho de Vento e 1 Roda d’Água no vale.',
    check: (s) => s.windmills >= 1 && s.waterwheels >= 1,
  },
  {
    id: 'desert_village',
    title: 'Vila das Dunas',
    sender: 'Comerciante Yara',
    message: 'O cheiro de especiarias e a sombra fresca do adobe deixaram o deserto ainda mais acolhedor.',
    hint: 'Construa pelo menos 2 estruturas do tema Deserto.',
    check: (s) => s.desertStructures >= 2,
  },
];

export class CozyScore {
  private unlocked = new Set<string>();

  public getUnlockedIds(): string[] {
    return Array.from(this.unlocked);
  }

  public setUnlockedIds(ids: string[]): void {
    this.unlocked = new Set(ids);
  }

  public evaluate(stats: WorldStats): PostcardDef[] {
    const newlyUnlocked: PostcardDef[] = [];
    for (const card of POSTCARDS) {
      if (!this.unlocked.has(card.id) && card.check(stats)) {
        this.unlocked.add(card.id);
        newlyUnlocked.push(card);
      }
    }
    return newlyUnlocked;
  }
}
