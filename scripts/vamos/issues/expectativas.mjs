/**
 * VAMOS — «Expectativas y realidades», diciembre 2026
 * (revista 5GrBFYuCZFXL3Agb7XGJ6X, slug expectativas-vs-realidad).
 *
 * A magazine of short pieces: many one-page testimonies, Q&A grids and
 * expectativa/realidad tables. Most headlines are outlined vector art, so
 * titles come from the page-3 contents, or from the page where the
 * headline is live text.
 *
 * The layouts the text layer cannot order — tables, Q&A grids, bold
 * lead-in bullets, a body that wraps round a sidebar — are in
 * `dropArticles` and come back through page-image recovery
 * (scripts/vamos/recovered/expectativas/).
 */

/** 1 cover · 2 editorial/masthead · 3 contents · 35 back-cover house ad. */
const skipPages = new Set([1, 2, 3, 35]);

const articles = [
  // p4–8
  { title: 'Las expectativas moldean las experiencias; la realidad moldea la madurez', anchor: 'Las expectativas influyen en cómo interpretamos lo que vivimos' },
  { title: 'Equilibrar pasión con realismo',                 anchor: 'Conversar con un joven recién salido de un curso' },
  { title: 'Misiones vs. realidad',                          anchor: 'Aquí tienes una lista de expectativas poco realistas' },
  { title: 'La fidelidad de Dios en mis giros inesperados',  anchor: 'No estoy caminando los caminos que alguna vez pensé' },
  { title: 'Expectativas superadas en la Misión',            anchor: 'Los misioneros no solo dan testimonio de luchas y sacrificios' },
  { title: 'Mejor de lo que pensé',                          anchor: 'En varios sentidos mis expectativas resultaron mejor' },
  { title: '¿Qué puedes hacer en solo un año?',              anchor: 'Esta es la realidad en muchos países no alcanzados' },
  // p9–13
  { title: 'Expectativas en el llamado misionero: una mirada desde la coordinación', anchor: 'Como coordinadora de envío de misioneros' },
  { title: 'Expectativas de hacer discípulos en el campo',   anchor: 'Cuanta emoción y deseo hay de llegar al campo' },
  { title: 'Las promesas de Dios frente a las falsas ilusiones', anchor: 'El misionero necesita entender las promesas de Dios' },
  { title: 'Expectativas irrealistas que misioneros latinos pueden tener', anchor: '1. "La gente me recibirá porque somos latinos."' },
  { title: 'Señales de que un misionero tiene expectativas irrealistas', anchor: 'Las expectativas poco realistas suelen manifestarse' },
  { title: 'No mi voluntad, sino la suya',                   anchor: 'Incluso Jesús tuvo un deseo distinto en Getsemaní' },
  { title: 'Sofocado de tanto calor, tan picante y tanta gente', anchor: 'Nunca pensé estar en un lugar con tanto calor' },
  // p14–17
  { title: 'La misión exige flexibilidad y creatividad',     anchor: 'Existe mucho énfasis en alcanzar a las etnias' },
  { title: 'Un papá espera todo para sus hijos',             anchor: 'Durante mis años de universidad conocí a personas' },
  { title: 'Escuchar antes de hablar',                       anchor: 'La proclamación del Evangelio en contextos diversos' },
  { title: 'Lecciones de una vida misionera en retrospectiva', anchor: 'Respondiendo a nuestras preguntas está Carmen' },
  { title: 'La realidad que superó todo entrenamiento',      anchor: 'La expectativa de la lucha espiritual no estaba calibrada' },
  { title: 'Expectativas mínimas, realidades máximas',       anchor: 'Hacer lo mínimo, esperando que sea suficiente' },
  { title: 'Creí que bastaba mi inglés',                     anchor: 'En todo mi tiempo de preparación para salir' },
  // p18–23
  { title: 'Tener la actitud correcta',                      anchor: 'El servicio transcultural presenta desafíos' },
  { title: 'Expectativas saludables',                        anchor: '1. Necesitaré aprender antes de poder servir eficazmente' },
  { title: 'Expectativas saludables y bíblicas',             anchor: '1. Definir correctamente el éxito' },
  { title: 'Consejos desde la experiencia misionera',        anchor: 'En medio de la pandemia, Yelen emprendió' },
  { title: 'Necesitan perseverar',                           anchor: 'Tener un llamado a un país o grupo étnico no alcanzado' },
  { title: 'Expectativas equivocadas: la raíz del estrés misionero', anchor: 'La salud y permanencia del obrero transcultural' },
  { title: 'El fruto se mide por misioneros enviados que permanecen', anchor: 'Puede suceder que quienes envían tengan falsas expectativas' },
  { title: 'Solteras y misión: expectativas que pesan', anchor: 'En muchas culturas latinas, persiste la expectativa' },
  // p24–28
  { title: 'Lecciones de flexibilidad y perseverancia',anchor: 'Respondiendo a nuestras preguntas está Roshni' },
  { title: 'Caravanas de oración y jóvenes transformados',   anchor: 'SIM se caracteriza por su trabajo en lugares remotos' },
  { title: 'Nadie me dijo cuánto dolería',                   anchor: 'Cuando decidí ser misionero, sabía que levantar fondos' },
  { title: 'Consejos para nuevos misioneros',                anchor: 'Gio, director de SIM Latinoamérica, nos ofrece' },
  { title: 'En realidad, no estaba tan sola',                anchor: 'Cuando Raquel Calderón se preparaba para servir en Albania' },
  { title: 'Expectativas saludables para la reentrada',      anchor: 'Regresar al país de origen es uno de los mayores desafíos' },
  // p29–34
  { title: 'Del púlpito al campo: lo que desearía haber sabido', anchor: 'Ahora que estoy sirviendo como misionero' },
  { title: 'Señales de que una iglesia enviadora tiene expectativas irreales', anchor: '• Mide el éxito principalmente por números' },
  { title: 'Expectativas irrealistas que pueden perjudicar a los misioneros', anchor: 'Reconocer estas expectativas ayuda a las iglesias enviadoras' },
  { title: 'La Iglesia como respaldo real',                  anchor: 'Gio, director de SIM Latinoamérica, deja algunos consejos' },
  { title: 'El compromiso con el misionero es compromiso con Dios', anchor: 'Los obreros esperan de sus líderes un apoyo constante' },
  { title: 'La permanencia depende de expectativas realistas', anchor: 'El retorno anticipado evitable señala una cuestión delicada' },
  { title: 'Iglesia misional verdadera',                     anchor: 'A veces tenemos expectativas equivocadas sobre nuestro involucramiento' },
  { title: 'Preparar bien al obrero para un ministerio duradero', anchor: 'Las iglesias deben comprender que se requiere una preparación' },
  { title: 'Prepárate: la tentación se acerca',              anchor: 'Ken Williams, misionero y consejero' },
  { title: 'Mitos sobre la vida misionera',                  anchor: 'Expectativa: “Una vez que Dios me llama' },
  { title: 'La persecución: más sutil de lo que imaginamos', anchor: 'Cinco veces este mes alguien comentó' },
];

export default {
  revistaId: '5GrBFYuCZFXL3Agb7XGJ6X',
  coverAssetId: '7pNHYw33yDAl7ypJkbAvyY',
  date: '2026-12-01',
  skipPages,
  live: new Set(),
  articles,
  /**
   * p7: Ruth's testimony runs into the right column above the second
   * piece; p33: Ken Williams' safeguards sit top right, above the «Mitos»
   * grid.
   */
  rowPages: new Set([7, 33]),
  /** Layouts the text layer cannot order — recovered from page images. */
  dropArticles: new Set([
    'Misiones vs. realidad',
    'Expectativas en el llamado misionero: una mirada desde la coordinación',
    'Expectativas irrealistas que misioneros latinos pueden tener',
    'Señales de que un misionero tiene expectativas irrealistas',
    'No mi voluntad, sino la suya',
    'Lecciones de una vida misionera en retrospectiva',
    /** ~134 words once Carmen's Q&A is off it: under the floor, not recovered. */
    'La realidad que superó todo entrenamiento',
    'Expectativas saludables',
    'Lecciones de flexibilidad y perseverancia',
    /** A reprint of the 2022-12 post: its slug exists, so import.mjs skips it. */
    'Nadie me dijo cuánto dolería',
    'Consejos para nuevos misioneros',
    'La persecución: más sutil de lo que imaginamos',
    /**
     * Clean in the layer but for one splice each: a pull quote, its
     * reference or a chart caption set where a sentence crosses columns
     * (p15, p18, p22 — the run-on exemption keeps those frames, so
     * `furniture` cannot reach them); paragraph breaks lost where the
     * frame wraps round a photo (p14, p21); numbered headings fused into
     * the paragraphs (p20); bullet labels run into their text (p33).
     */
    'La misión exige flexibilidad y creatividad',
    'Escuchar antes de hablar',
    'Tener la actitud correcta',
    'Expectativas saludables y bíblicas',
    'Consejos desde la experiencia misionera',
    'Expectativas equivocadas: la raíz del estrés misionero',
    'Prepárate: la tentación se acerca',
    /**
     * After the Word cross-check (2026-11-30): p28's eight items were one
     * paragraph; p30 prints «los menos alcanzados el mundo», a typo the
     * editor's Word file gives as «del mundo».
     */
    'Expectativas saludables para la reentrada',
    'La Iglesia como respaldo real',
  ]),
  /**
   * No photograph of their own: p6 and p7's lower piece carry only clip
   * art, p8's photo heads the right-hand piece, p31's only large image is a
   * church-plant flyer, p32's photo belongs to «Iglesia misional verdadera».
   *
   * After the import, these five drafts got photos from the editor's Drive
   * folder (`AA imagenes`, unused in the issue) in place of the cover:
   * Fotolia_suitcasegirl_S, culturegrow, ExpectativasR (6).jpg,
   * ExpectativasR (10), estudiaorando, in this order. import.mjs skips
   * existing slugs, so a re-run leaves those heroes alone.
   */
  coverHero: new Set([
    'Misiones vs. realidad',
    'Expectativas superadas en la Misión',
    'Mejor de lo que pensé',
    'La permanencia depende de expectativas realistas',
    'Preparar bien al obrero para un ministerio duradero',
  ]),
  noHeroSkip: new Set(),
  /**
   * p9: the scorer picks the author's headshot over the photo. doc-9_3 is
   * stored rotated in the PDF, so pdftohtml gives it a negative height and
   * score.mjs cannot see it. Both fixed by hand in export/ before import:
   * `magick doc-9_3.jpg -rotate 90 doc-9_3.jpg`, and in html/doc.xml its
   * entry set to top="206" height="413".
   */
  heroOverride: {
    '¿Qué puedes hacer en solo un año?': 'doc-8_3.jpg',
    'Expectativas en el llamado misionero: una mirada desde la coordinación': 'doc-9_3.jpg',
    'Solteras y misión: expectativas que pesan': 'doc-23_4.jpg',
    /** p24: the top-right photo heads «Caravanas» (under the floor); Roshni's is bottom left. */
    'Lecciones de flexibilidad y perseverancia': 'doc-24_3.jpg',
  },
  /**
   * Pull quotes and a chart caption set between a column's foot and the
   * next column's head, which otherwise land mid-sentence.
   */
  furniture: /^(“?Solo en Dios halla descanso mi alma|"?Padre, si quieres, pasa de mí esta copa|Esfuércense y cobren ánimo|La transición cultural muestra cómo las expectativas)/i,
};
