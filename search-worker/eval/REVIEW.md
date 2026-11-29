# Search eval: draft for review

Draft by Claude, 2026-11-29. Baseline on the dev Worker (current settings): **hit@1 67% · hit@3 79% · hit@10 88% · MRR 0.736**. Empty-result check 0/1; duplicate check 0/2.

**How to review:** for each query, check that the *Expected* pages are what a reader should find. Mark one of:
- **OK**
- **change**: name the right pages
- **drop**: a bad test query

*Current top 3* shows what search returns today, so you can also say "the current #1 is actually fine".

Edit this file or just reply in chat. I'll update `search-eval.json` from your answers.

Rank = position of the best expected page today (– = not in the top 10). ✓ = expected page in the top 3.

## ✓ `name-fulani`: «fulani»  
*name* · rank today **1**

People group with ~29 pages on both sites; any strong fulani page near the top counts.

**Expected:**
- ¿Quiénes son los fulani? Preguntas y respuestas con Jon Banke, el experto en fulani de SIM. (hist:/sim/fulani-culture-nomadic-life-gospel-ministry/)
- La Buena Noticia se extiende de un fulani a toda una aldea fulani (sim:/blog/2025-10/la-buena-noticia-se-extiende-de-un-fulani-a-toda-una-aldea-fulani/)
- Cómo comenzó a moverse el evangelio entre los fulani (hist:/sim/history-gospel-spread-into-fulani/)

**Current top 3:**
1. La Buena Noticia se extiende de un fulani a toda una aldea fulani (sim:/blog/2025-10/la-buena-noticia-se-extiende-de-un-fulani-a-toda-una-aldea-fulani/) · tier 1, score 0.754
2. Vivir entre los fulani: El viaje lleno de gozo de Christine (sim:/blog/2025-10/vivir-entre-los-fulani-el-viaje-de-alegria-de-christine/) · tier 1, score 0.723
3. Un oasis de esperanza para los niños fulani (sim:/blog/2025-10/un-oasis-de-esperanza-para-los-ninos-fulani/) · tier 1, score 0.712

**Your verdict:**

## ✓ `name-jon-banke`: «Jon Banke»  
*name* · rank today **2**

A person's name: keyword matching has to carry it (meaning alone won't).

**Expected:**
- ¿Quiénes son los fulani? Preguntas y respuestas con Jon Banke, el experto en fulani de SIM. (hist:/sim/fulani-culture-nomadic-life-gospel-ministry/)
- Alcanzando al pueblo fulani: Perspectivas de Jon Banke, experto de SIM en ministerios fulani (hist:/sim/reaching-the-fulani-people/)

**Current top 3:**
1. Iluminación sobre los Peuls con Jon Banke (hist:/simfr/eclairage-sur-les-peuls-avec-jon-banke/) · tier 1, score 0.765
2. Alcanzando al pueblo fulani: Perspectivas de Jon Banke, experto de SIM en ministerios fulani (hist:/sim/reaching-the-fulani-people/) · tier 1, score 0.755
3. ¿Quiénes son los fulani? Preguntas y respuestas con Jon Banke, el experto en fulani de SIM. (hist:/sim/fulani-culture-nomadic-life-gospel-ministry/) · tier 1, score 0.734

**Your verdict:**

## ✓ `name-quechuas`: «quechuas»  
*name* · rank today **1**

Plural people-group name in the title.

**Expected:**
- Los quechuas del Huallaga (sim:/blog/2011-11/los-quechuas-del-huallaga/)

**Current top 3:**
1. Los quechuas del Huallaga (sim:/blog/2011-11/los-quechuas-del-huallaga/) · tier 1, score 0.791
2. Fortaleciendo a los creyentes bolivianos (hist:/simuk/bolstering-bolivian-believers/) · tier 3, score 0.681
3. La Natividad Peruana (hist:/simau/the-peruvian-nativity-scene/) · tier 3, score 0.675

**Your verdict:**

## ✓ `name-wolof`: «wolof»  
*name* · rank today **1**

Rare word; one clear page.

**Expected:**
- Una iglesia wolof en crecimiento y un legado evangélico duradero (hist:/sim/wolof-church-planting-senegal/)

**Current top 3:**
1. Una iglesia wolof en crecimiento y un legado evangélico duradero (hist:/sim/wolof-church-planting-senegal/) · tier 1, score 0.751
2. La IA al servicio de la traducción de la Biblia en wolof (hist:/simfr/l-ia-au-service-de-la-traduction-de-la-bible-en-wolof/) · tier 1, score 0.756
3. La Inteligencia Artificial trae gloria evangélica en Senegal (hist:/sim/artificial-intelligence-brings-gospel-glory/) · tier 3, score 0.735

**Your verdict:**

## ✓ `name-founders`: «Rowland Bingham»  
*name* · rank today **1**

SIM's founder; the name is in the body, not the titles.

**Expected:**
- 3 jóvenes que hicieron historia (sim:/blog/2020-01/3-jovenes-que-hicieron-historia/)
- Obediencia que marcó la historia (sim:/blog/2020-01/obediencia-que-marco-la-historia/)
- Una historia de obediencia (sim:/blog/2025-12/una-historia-de-obediencia/)

**Current top 3:**
1. Una historia de obediencia (sim:/blog/2025-12/una-historia-de-obediencia/) · tier 3, score 0.75
2. Obediencia que marcó la historia (sim:/blog/2020-01/obediencia-que-marco-la-historia/) · tier 3, score 0.726
3. 3 jóvenes que hicieron historia (sim:/blog/2020-01/3-jovenes-que-hicieron-historia/) · tier 3, score 0.706

**Your verdict:**

## ✓ `place-senegal`: «Senegal»  
*place* · rank today **1**

Country name.

**Expected:**
- Una iglesia wolof en crecimiento y un legado evangélico duradero (hist:/sim/wolof-church-planting-senegal/)
- La carpintería y el evangelio ofrecen esperanza a los niños de la calle senegaleses. (hist:/sim/carpentry-gospel-hope-senegal-street-boys/)
- Pequeño pero Resiliente Senegal (hist:/sportsfriends/small-but-resilient-senegal/)

**Current top 3:**
1. Pequeño pero Resiliente Senegal (hist:/sportsfriends/small-but-resilient-senegal/) · tier 1, score 0.743
2. La Inteligencia Artificial trae gloria evangélica en Senegal (hist:/sim/artificial-intelligence-brings-gospel-glory/) · tier 1, score 0.691
3. Una experiencia de corto plazo antes de salir a largo plazo (sim:/blog/2024-12/una-experiencia-de-corto-plazo-antes-de-salir-a-largo-plazo/) · tier 3, score 0.757

**Your verdict:**

## ✓ `place-ebola-liberia`: «ébola en Liberia»  
*place* · rank today **1**

Event + place; checks accent-insensitive matching (ébola/Ébola).

**Expected:**
- Tratando a los sobrevivientes de Ébola en Liberia (hist:/simusa/treating-ebola-survivors-in-liberia/)
- “MÁS IMPORTANTE AÚN, OREN PARA QUE PODAMOS SER FIELES” (sim:/blog/2014-09/mas-importante-aun-oren-para-que-podamos-ser-fieles/)

**Current top 3:**
1. Tratando a los sobrevivientes de Ébola en Liberia (hist:/simusa/treating-ebola-survivors-in-liberia/) · tier 1, score 0.778
2. Salud y evangelio en las minas (sim:/blog/2020-09/salud-y-evangelio-en-las-minas/) · tier 4, score 0.765
3. “MÁS IMPORTANTE AÚN, OREN PARA QUE PODAMOS SER FIELES” (sim:/blog/2014-09/mas-importante-aun-oren-para-que-podamos-ser-fieles/) · tier 4, score 0.756

**Your verdict:**

## ✓ `phrase-iglesia-local`: «"iglesia local"»  
*phrase* · rank today **1**

Quoted: exact phrase only, title matches first.

**Expected:**
- La Iglesia local es un puerto (sim:/blog/2023-12/la-iglesia-local-es-un-puerto/)
- Desde la Iglesia Local Hasta lo Último de la Tierra (sim:/blog/2014-12/desde-la-iglesia-local-hasta-lo-ultimo-de-la-tierra/)

**Current top 3:**
1. La Iglesia local es un puerto (sim:/blog/2023-12/la-iglesia-local-es-un-puerto/) · tier 1, score 0.775
2. Desde la Iglesia Local Hasta lo Último de la Tierra (sim:/blog/2014-12/desde-la-iglesia-local-hasta-lo-ultimo-de-la-tierra/) · tier 1, score 0.758
3. Desarrollando Líderes de Iglesia Local y Globalmente (hist:/simau/growing-church-leaders-locally-globally/) · tier 1, score 0.724

**Your verdict:**

## ✗ `question-llamado`: «cómo saber si Dios me llama a las misiones»  
*question* · rank today **5**

Long natural question: the case where 'all words somewhere on the page' (tier 4) currently lets weak pages in.

**Expected:**
- Preguntas acerca de tu llamado (sim:/blog/2019-10/preguntas-acerca-de-tu-llamado/)
- Discerniendo la Voluntad de Dios (sim:/blog/2014-09/discerniendo-la-voluntad-de-dios/)

**Current top 3:**
1. Dios llama y la iglesia envia (sim:/blog/2020-12/dios-llama-y-la-iglesia-envia/) · tier 4, score 0.865
2. ¿Y si el voto que se te pudiera hacer para 2020 fuera responder al llamado de la misión? (hist:/simfr/et-si-le-v-u-que-l-on-pouvait-te-faire-pour-2020-etait-de-repondre-a-l-appel-de-la-mission/) · tier 4, score 0.722
3. Mi mundo era mi ciudad (sim:/blog/2013-06/mi-mundo-era-mi-ciudad/) · tier 4, score 0.684

**Your verdict:**

## ✗ `question-requisitos`: «qué necesito para ser misionero»  
*question* · rank today **–**

Different words from the best page's title ('requisitos y pasos'): meaning has to find it.

**Expected:**
- Cómo ir al campo misionero: pasos, requisitos y preparación (sim:/blog/2019-10/requisitos-y-pasos-para-ser-misionero/)
- ¿Qué tipo de habilidades para la vida se necesitan? ¿Debería tener una cierta edad para convertirme en misionero? (hist:/simusa/what-kind-of-life-skills-are-needed/)
- ¿Qué tipo de habilidades laborales se necesitan para convertirse en misionero? (hist:/simusa/what-kind-of-work-skills-are-needed-to-become-a-missionary/)

**Current top 3:**
1. ¿Qué tipo de rasgos de carácter necesito para convertirme en misionero? (hist:/simusa/what-kind-of-character-traits-do-i-need-to-become-a-missionary/) · tier 2, score 0.848
2. ¿Necesito formación en un seminario para ser misionero? (hist:/simusa/do-i-need-seminary-training-to-be-a-missionary/) · tier 2, score 0.844
3. ¿Necesito un título universitario para ser misionero? (hist:/simusa/do-i-need-a-college-degree-to-be-a-missionary/) · tier 2, score 0.826

**Your verdict:**

## ✗ `question-fondos`: «cómo recaudar fondos para ir a la misión»  
*question* · rank today **–**

Practical question; the VAMOS finance edition (2022-12) answers it.

**Expected:**
- Reunamos fondos con estrategia (sim:/blog/2022-12/reunamos-fondos-con-estrategia/)
- Empieza conmigo: una visión bíblica del sostenimiento misionero (sim:/blog/2025-12/empieza-conmigo-una-vision-biblica-del-sostenimiento-misionero/)
- Mitos sobre finanzas en misión (sim:/blog/2022-12/mitos-sobre-finanzas-en-mision/)

**Current top 3:**
1. Las mamás japonesas ayudan a Tia a compartir el evangelio. (hist:/sim/sharing-gospel-japan-mission-worker/) · tier 4, score 0.698
2. Los trabajadores de WAMO celebran su SLC inaugural (hist:/sim/wamo-workers-celebrate-their-inaugural-slc/) · tier 4, score 0.574
3. ¿Y si recaudar apoyo se siente incómodo? (hist:/simusa/what-if-raising-support-feels-uncomfortable/) · tier 4, score 0.552

**Your verdict:**

## ✓ `topic-deportivo`: «ministerio deportivo»  
*topic* · rank today **1**

Exact phrase in a title: should be #1 (it was #2 on meaning alone).

**Expected:**
- 8 pasos para iniciar un ministerio deportivo en una iglesia (sim:/blog/2026-09/8-pasos-para-iniciar-un-ministerio-deportivo-en-una-iglesia/)

**Current top 3:**
1. 8 pasos para iniciar un ministerio deportivo en una iglesia (sim:/blog/2026-09/8-pasos-para-iniciar-un-ministerio-deportivo-en-una-iglesia/) · tier 1, score 0.779
2. Ministerio Deportivo como Herramienta para la Paz en Kenia (hist:/sportsfriends/sports-ministry-as-a-tool-for-peace-in-kenya/) · tier 1, score 0.557
3. Campamento de Ministerio Deportivo en Kenia (hist:/sportsfriends/sports-ministry-camp-in-kenya/) · tier 1, score 0.54

**Your verdict:**

## ✗ `topic-traduccion`: «traducción de la Biblia»  
*topic* · rank today **8**

One of Historias' suggestion chips.

**Expected:**
- La Biblia en Sus Propias Palabras: Éxitos de la Traducción Indígena (sim:/blog/2024-07/los-verdaderos-casos-de-exito-en-la-traduccion-biblica/)
- El rol de la mujer en la traducción bíblica (sim:/blog/2022-05/el-rol-de-la-mujer-en-la-traduccion-biblica/)
- Algunos Motivos de Oración por la Traducción de la Biblia (sim:/blog/2014-06/algunos-motivos-de-oracion-por-la-traduccion-de-la-biblia/)

**Current top 3:**
1. ¡Una nueva traducción de la Biblia! (hist:/simuk/a-new-bible-translation/) · tier 1, score 0.776
2. La traducción de la Biblia en lengua monkolée (hist:/simfr/la-traduction-de-la-bible-en-langue-monkolee/) · tier 1, score 0.775
3. La IA al servicio de la traducción de la Biblia en wolof (hist:/simfr/l-ia-au-service-de-la-traduction-de-la-bible-en-wolof/) · tier 1, score 0.762

**Your verdict:**

## ✓ `topic-budismo`: «budismo y cristianismo»  
*topic* · rank today **1**

All words in one title.

**Expected:**
- Diferencias entre el budismo y el cristianismo (sim:/blog/2020-10/diferencias-entre-el-budismo-y-el-cristianismo/)

**Current top 3:**
1. Diferencias entre el budismo y el cristianismo (sim:/blog/2020-10/diferencias-entre-el-budismo-y-el-cristianismo/) · tier 2, score 0.826
2. Retos para los misioneros autóctonos (sim:/blog/2020-10/retos-para-los-misioneros-autoctonos/) · tier 4, score 0.535
3. Algo esta pasando en el Himalaya (sim:/blog/2020-10/algo-esta-pasando-en-el-himalaya/) · tier 4, score 0.527

**Your verdict:**

## ✓ `topic-refugiados`: «refugiados»  
*topic* · rank today **1**

Broad topic, ~28 pages.

**Expected:**
- Biu comparte el evangelio en un campo de refugiados en Sudán del Sur (hist:/sim/biu-shares-the-gospel-in-a-south-sudan-refugee-camp/)
- Dando la bienvenida al extraño: Ministrando a los refugiados ucranianos (hist:/simusa/welcoming-the-stranger-ministering-to-ukrainian-refugees/)
- Mostrando el amor de Jesús a los refugiados en Australia (hist:/simau/showing-jesus-love-to-refugees-in-australia/)

**Current top 3:**
1. Dando la bienvenida al extraño: Ministrando a los refugiados ucranianos (hist:/simusa/welcoming-the-stranger-ministering-to-ukrainian-refugees/) · tier 1, score 0.618
2. Ministerio de refugiados – Experiencia en la isla de Lesbos y Alemania (hist:/simza/refugee-ministry-lesvos-island-and-germany-experience/) · tier 1, score 0.614
3. Los que ayudan a los refugiados de Ucrania (hist:/simnz/helpers/) · tier 1, score 0.608

**Your verdict:**

## ✓ `topic-discapacidad`: «discapacidad»  
*topic* · rank today **1**

Spanish version of the English query below.

**Expected:**
- Sirviendo a las Personas Con Discapacidad (sim:/blog/2014-11/sirviendo-a-las-personas-con-discapacidad/)
- Equipando para la Inclusión de Personas con Discapacidad en la Misión de Dios (hist:/simau/equipping-for-disability/)
- Criar a nuestro hijo con discapacidades mientras servimos en Mozambique (hist:/sim/raising-son-disabilities-serving-mozambique/)

**Current top 3:**
1. Sirviendo a las Personas Con Discapacidad (sim:/blog/2014-11/sirviendo-a-las-personas-con-discapacidad/) · tier 1, score 0.796
2. Equipando para la Inclusión de Personas con Discapacidad en la Misión de Dios (hist:/simau/equipping-for-disability/) · tier 1, score 0.75
3. Reseña del libro “La discapacidad en la misión - el tesoro oculto de la iglesia” (hist:/simau/book-review-of-disability-in-mission-the-church/) · tier 1, score 0.715

**Your verdict:**

## ✓ `topic-choque-cultural`: «choque cultural»  
*topic* · rank today **1**

Phrase in one title.

**Expected:**
- La soledad y el choque cultural (sim:/blog/2015-12/la-soledad-y-el-choque-cultural/)

**Current top 3:**
1. La soledad y el choque cultural (sim:/blog/2015-12/la-soledad-y-el-choque-cultural/) · tier 1, score 0.711
2. Ayúdalos en el proceso (sim:/blog/2013-04/ayudalos-en-el-proceso/) · tier 3, score 0.789
3. Repensando la misión (hist:/simuk/rethinking-mission/) · tier 3, score 0.753

**Your verdict:**

## ✓ `topic-hijos`: «hijos de misioneros»  
*topic* · rank today **2**

Exact title of a revista edition, plus articles.

**Expected:**
- Hijos de Misioneros (sim:/revistavamos/hijos-de-misioneros/)
- ¿Cómo pueden los hijos de misioneros navegar el cambio de países? (hist:/simusa/how-can-missionary-kids-navigate-moving-countries/)
- ¿Involucrar a mis hijos en la misión? (sim:/blog/2020-09/involucrar-mis-hijos-en-la-mision/)

**Current top 3:**
1. La vida de los hijos de misioneros en el campo (hist:/simfr/la-vie-des-enfants-de-missionnaires-sur-le-champ/) · tier 1, score 0.777
2. ¿Cómo pueden los hijos de misioneros navegar el cambio de países? (hist:/simusa/how-can-missionary-kids-navigate-moving-countries/) · tier 1, score 0.751
3. Hijos de Misioneros (sim:/revistavamos/hijos-de-misioneros/) · tier 1, score 0.696

**Your verdict:**

## ✓ `topic-salud-mental`: «salud mental»  
*topic* · rank today **1**

Edition + articles.

**Expected:**
- Salud Mental (sim:/revistavamos/salud-mental/)
- La Biblia y la salud mental (sim:/blog/2021-02/la-biblia-y-la-salud-mental/)
- Salud mental y batalla espiritual (sim:/blog/2026-03/salud-mental-y-batalla-espiritual/)

**Current top 3:**
1. Salud mental y batalla espiritual (sim:/blog/2026-03/salud-mental-y-batalla-espiritual/) · tier 1, score 0.804
2. Salud Mental (sim:/revistavamos/salud-mental/) · tier 1, score 0.804
3. La Biblia y la salud mental (sim:/blog/2021-02/la-biblia-y-la-salud-mental/) · tier 1, score 0.785

**Your verdict:**

## ✓ `topic-corto-plazo`: «misiones a corto plazo»  
*topic* · rank today **3**

Words not contiguous in the best title.

**Expected:**
- ¿Misiones a largo o corto plazo? (sim:/blog/2020-09/misiones-largo-o-corto-plazo/)
- Una experiencia de corto plazo antes de salir a largo plazo (sim:/blog/2024-12/una-experiencia-de-corto-plazo-antes-de-salir-a-largo-plazo/)

**Current top 3:**
1. Por qué hacemos misiones a corto plazo (hist:/sportsfriends/why-we-do-short-term-missions/) · tier 1, score 0.824
2. Bellamente Resistente: Una Mirada Interna a las Misiones a Corto Plazo (hist:/sportsfriends/beautifully-tough-an-inside-view-on-short-term-missions/) · tier 1, score 0.813
3. ¿Misiones a largo o corto plazo? (sim:/blog/2020-09/misiones-largo-o-corto-plazo/) · tier 2, score 0.821

**Your verdict:**

## ✗ `topic-musulmanes`: «evangelizar a musulmanes»  
*topic* · rank today **–**

Verb + plural; tests whether light plural stemming helps (musulmanes/musulmán).

**Expected:**
- Alcanzando a una tribu musulmana: Los Maninka (sim:/blog/2024-07/alcanzando-a-los-maninka/)
- Una propuesta difícil para el líder musulmán (sim:/blog/2026-09/una-propuesta-dificil-para-el-lider-musulman/)

**Current top 3:**
1. ¿Cómo puedo ministrar a los inmigrantes musulmanes? (hist:/simusa/how-can-i-minister-to-muslim-immigrants/) · tier 3, score 0.796
2. Dios está invitando a su iglesia a servir a musulmanes (sim:/blog/2023-09/dios-esta-invitando-a-su-iglesia-a-servir-a-musulmanes/) · tier 3, score 0.673
3. Fuentes de Vida (sim:/blog/2014-02/fuentes-de-vida/) · tier 4, score 0.718

**Your verdict:**

## ✓ `english-disability`: «disability»  
*english* · rank today **1**

Real query from the log (you, 28 Nov). English word, Spanish pages: only meaning can find these.

**Expected:**
- Sirviendo a las Personas Con Discapacidad (sim:/blog/2014-11/sirviendo-a-las-personas-con-discapacidad/)
- Equipando para la Inclusión de Personas con Discapacidad en la Misión de Dios (hist:/simau/equipping-for-disability/)
- Criar a nuestro hijo con discapacidades mientras servimos en Mozambique (hist:/sim/raising-son-disabilities-serving-mozambique/)

**Current top 3:**
1. Equipando para la Inclusión de Personas con Discapacidad en la Misión de Dios (hist:/simau/equipping-for-disability/) · tier 5, score 0.273
2. ¿Soy Diferente? (sim:/blog/2014-11/soy-diferente/) · tier 5, score 0.279
3. Abriendo Puertas para Trabajar Juntos en Misión (hist:/simau/opening-doors-to-work-together-in-mission/) · tier 5, score 0.269

**Your verdict:**

## ✗ `duplicate-quienes-fulani`: «quiénes son los fulani»  
*duplicate* · rank today **1** · ⚠ both duplicates shown

Two Historias pages that look like the same piece (sim/ and simuk/), but with different titles, so today's dedupe doesn't merge them. Same story or not? See the questions at the end.

**Expected:**
- ¿Quiénes son los fulani? Preguntas y respuestas con Jon Banke, el experto en fulani de SIM. (hist:/sim/fulani-culture-nomadic-life-gospel-ministry/)
- ¿Quiénes son los fulani? (hist:/simuk/who-are-the-fulani/)

**Current top 3:**
1. ¿Quiénes son los fulani? Preguntas y respuestas con Jon Banke, el experto en fulani de SIM. (hist:/sim/fulani-culture-nomadic-life-gospel-ministry/) · tier 1, score 0.663
2. ¿Quiénes son los fulani? (hist:/simuk/who-are-the-fulani/) · tier 1, score 0.628
3. La Buena Noticia se extiende de un fulani a toda una aldea fulani (sim:/blog/2025-10/la-buena-noticia-se-extiende-de-un-fulani-a-toda-una-aldea-fulani/) · tier 2, score 0.79

**Your verdict:**

## ✗ `duplicate-mariama`: «Mariama»  
*duplicate* · rank today **1** · ⚠ both duplicates shown

Same story on both sites (from the Sept cross-link audit), different titles. Should both show, or only one? See REVIEW.md.

**Expected:**
- Tratamiento de Mariama (sim:/blog/2020-09/tratamiento-de-mariama/)
- Mariama Recibe Tratamiento que da Vida (hist:/simau/mariama-receives-life-giving-treatment/)

**Current top 3:**
1. Tratamiento de Mariama (sim:/blog/2020-09/tratamiento-de-mariama/) · tier 1, score 0.763
2. Mariama Recibe Tratamiento que da Vida (hist:/simau/mariama-receives-life-giving-treatment/) · tier 1, score 0.705
3. Aquí hay un lugar para todos (sim:/blog/2020-09/aqui-hay-un-lugar-para-todos/) · tier 3, score 0.703

**Your verdict:**

## ✗ `negative-cats`: «cats»  
*negative* · rank today **–** · ⚠ 10 results (expected none)

Real query from the log; nothing relevant exists, so ideally no results (it returned 6).

**Expected:** no results

**Current top 3:**
1. ¿Eres un agente de cambio? (hist:/simuk/are-you-a-game-changer/) · tier 5, score 0.264
2. ¿Estación terminal o punto de giro? (hist:/dmg/endstation-oder-turnaround/) · tier 5, score 0.244
3. ¿CÓMO SE SIENTEN? (sim:/blog/2023-12/como-se-sienten/) · tier 5, score 0.249

**Your verdict:**

## Questions for you

1. **Mariama:** the same story is on misionessim (*Tratamiento de Mariama*) and on Historias (*Mariama Recibe Tratamiento que da Vida*), with different titles. Should search show only one copy (which?) or both?
2. **«quiénes son los fulani»:** two Historias pages (`sim/fulani-culture…` and `simuk/who-are-the-fulani`) look like the same piece, but their titles differ, so dedupe doesn't merge them. Same story, or genuinely different articles?
3. **«cats» and other junk:** should a meaningless query show *no results*, or are a few loosely related results acceptable?
4. **English queries** like «disability»: keep them as a goal (meaning-based search handles them), or out of scope?
5. Any **real queries** you know people ask (from WhatsApp, email, events) that should be added?
