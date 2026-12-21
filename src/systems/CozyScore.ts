export interface WorldStats {
  tracks: number;
  bridges: number;
  trees: number;
  lanterns: number;
  cottages: number;
  stations: {
    tea_house: boolean;
    bakery: boolean;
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
  check: (stats: WorldStats, score: number) => boolean;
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
    hint: 'Alcance 60 pontos de Encanto do Vale.',
    check: (_s, score) => score >= 60,
  },
  {
    id: 'shinkansen_legend',
    title: 'A Lenda do Vale',
    sender: 'Inspetor Ren',
    message: 'Você descobriu o Expresso Shinkansen escondido! Silencioso, veloz e cheio de charme.',
    hint: 'Dizem que puxar a corda do apito cinco vezes desperta um segredo nos trilhos...',
    check: (s) => Boolean(s.shinkansenActive),
  },
];

export class CozyScore {
  private unlocked = new Set<string>();
  private score = 0;

  public getScore(): number {
    return this.score;
  }

  public getUnlockedIds(): string[] {
    return Array.from(this.unlocked);
  }

  public setUnlockedIds(ids: string[]): void {
    this.unlocked = new Set(ids);
  }

  public evaluate(stats: WorldStats): PostcardDef[] {
    this.score =
      stats.tracks * 1 +
      stats.bridges * 3 +
      stats.trees * 2 +
      stats.lanterns * 3 +
      stats.cottages * 5 +
      (stats.stations.tea_house ? 8 : 0) +
      (stats.stations.bakery ? 8 : 0) +
      (stats.stations.observatory ? 8 : 0) +
      (stats.stations.train_station ? 12 : 0);

    const newlyUnlocked: PostcardDef[] = [];
    for (const card of POSTCARDS) {
      if (!this.unlocked.has(card.id) && card.check(stats, this.score)) {
        this.unlocked.add(card.id);
        newlyUnlocked.push(card);
      }
    }
    return newlyUnlocked;
  }
}
