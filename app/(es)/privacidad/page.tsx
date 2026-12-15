import type { Metadata } from "next";
import Link from "next/link";
import { ANALYTICS_ENABLED, ANALYTICS_RETENTION_MONTHS } from "../../../lib/analytics";

export const metadata: Metadata = {
  title: "Política de privacidad",
  description:
    "Qué datos personales recogemos en misionessim.org, para qué los usamos, con quién los compartimos y cómo puedes pedir su eliminación.",
  alternates: { canonical: "/privacidad/" },
};

const CONTACT_EMAIL = "sim.preguntas@sim.org";

/**
 * Covers the places the site collects data: the enquiry forms, site search
 * (search.misionessim.org) and Google Analytics. Every analytics passage is gated on ANALYTICS_ENABLED
 * from lib/analytics.ts — the same flag the root layout uses to decide whether
 * to load gtag.js — so the policy and the tracking can never drift apart.
 *
 * No cookie banner, deliberately. The site is aimed at Latin America and does
 * not target the EU, so GDPR's Art. 3(2) hooks (offering services to, or
 * monitoring the behaviour of, people in the Union) are not engaged and the
 * ePrivacy consent rule does not bite. If that ever changes — a Spain-facing
 * campaign, an EU office — the fix is Google consent mode with a regional
 * `analytics_storage: 'denied'` default, plus a consent section here.
 *
 * DRAFT — describes what the site actually does today, but it has not been
 * reviewed by anyone qualified. Two things still need confirming: the form
 * processor named under "Para qué los usamos" (it has to match whatever
 * NEXT_PUBLIC_CONTACT_ENDPOINT points at) and the enquiry retention period,
 * which is still a description of intent rather than a stated SIM policy.
 */
const SECTIONS = [
  {
    title: "Quiénes somos",
    paragraphs: [
      "SIM Latinoamérica es responsable del tratamiento de los datos personales que se recogen en este sitio, misionessim.org. Puedes contactarnos en cualquier momento escribiendo a nuestro correo de consultas.",
    ],
  },
  {
    title: "Qué datos recogemos",
    paragraphs: [
      "Por un lado, los datos que tú nos entregas voluntariamente al completar el formulario de la página Sirve con SIM: tu nombre y apellido, tu teléfono, tu correo electrónico, tu país y el comentario o consulta que decidas escribir.",
      "También los que nos dejas en el formulario de la campaña «Cuán hermosos son los pies»: tu nombre y tu correo electrónico y, solo si decides contárnoslo, en qué quieres participar (saber más, orar o dar), tu país, tu número de WhatsApp y tu rol en la iglesia.",
      ...(ANALYTICS_ENABLED
        ? [
            "Por otro, cuando navegas por el sitio se recogen de forma automática algunos datos de uso: las páginas que visitas y cuándo, algunos clics (por ejemplo, si descargas una revista en PDF, abres uno de sus artículos o envías un formulario, aunque sin su contenido), el país y la ciudad aproximada desde los que llegas, el tipo de dispositivo y navegador que usas, y el enlace o buscador que te trajo hasta aquí.",
            "No utilizamos cookies de publicidad, no vendemos estos datos a nadie y no los cruzamos con lo que nos escribes en el formulario.",
          ]
        : [
            "Este sitio no utiliza cookies de publicidad ni de seguimiento, y no creamos perfiles de navegación de quienes lo visitan.",
          ]),
    ],
  },
  ...(ANALYTICS_ENABLED
    ? [
        {
          title: "Cookies y estadísticas de uso",
          paragraphs: [
            "Usamos Google Analytics para entender cómo se usa el sitio: qué contenidos se leen, qué páginas cuesta encontrar y desde qué países nos visitan. Lo hacemos para mejorar el sitio y decidir qué publicar; no lo usamos para mostrarte publicidad ni para venderte nada.",
            "Para poder contarlo, Google Analytics guarda cookies en tu navegador con un identificador aleatorio. Ese identificador permite reconocer tu navegador entre una visita y otra, de modo que varias páginas vistas se cuenten como una sola persona y no como visitantes distintos. No contiene tu nombre ni tu correo electrónico, y no lo unimos a los datos que nos dejas en el formulario de Sirve con SIM.",
            "Si recibes nuestro boletín por correo, sus enlaces llevan un código de suscriptor: un código aleatorio, no tu nombre ni tu correo electrónico. Al llegar al sitio desde uno de esos enlaces, lo guardamos en tu navegador y se lo enviamos a Google Analytics, de modo que tus visitas, también las siguientes, quedan asociadas a tu suscripción al boletín. Es el mismo código que usa movilicemos.org, al que lo pasamos cuando sigues uno de nuestros enlaces hacia allí, para reconocer como una sola a la misma persona suscrita en ambos sitios. Para dejar de asociarlas, borra los datos de este sitio en tu navegador.",
            "El tratamiento lo realiza Google por nuestra instrucción, en sus servidores, que están fuera de tu país. Puedes consultar cómo trata Google esta información en sus propias políticas de privacidad.",
            "Puedes impedir esta recogida cuando quieras: borra o bloquea las cookies desde la configuración de tu navegador, o instala el complemento de inhabilitación de Google Analytics que ofrece la propia Google. El sitio seguirá funcionando igual.",
          ],
        },
      ]
    : []),
  {
    // Mirrors what search-worker logs (search-worker/src/index.ts, click.ts) and
    // its 180-day retention cron. Same text on historias.misionessim.org.
    title: "Búsquedas en el sitio",
    paragraphs: [
      "Cuando usas el buscador guardamos el texto de la búsqueda, la fecha y hora, el sitio desde el que buscaste, el número de resultados y el resultado en el que hiciste clic. No guardamos tu dirección IP ni otros datos de tu dispositivo. Te pedimos no escribir datos personales en el buscador.",
      "Usamos esta información solo para mejorar el contenido y el buscador, y la eliminamos automáticamente después de 6 meses. El buscador funciona en los servidores de Cloudflare, que tratan estos datos únicamente por nuestra instrucción.",
    ],
  },
  {
    title: "Para qué los usamos y con quién los compartimos",
    paragraphs: [
      "Usamos los datos del formulario con un único fin: responder tu consulta y acompañarte en la conversación sobre servir con SIM. No los vendemos, no los cedemos a terceros con fines comerciales y no los usamos para enviarte publicidad que no hayas pedido.",
      "Los datos del formulario de la campaña «Cuán hermosos son los pies» los usamos para enviarte noticias de la campaña, invitarte a nuestros grupos y canales de WhatsApp si nos diste tu número, y ponerte en contacto con el equipo de SIM según lo que nos contaste. Al terminar la campaña añadimos tu nombre y tu correo a nuestra lista de noticias de SIM Latinoamérica, de la que puedes darte de baja en cualquier momento desde cualquiera de sus correos.",
      "El envío de los formularios se procesa a través de servicios externos de formularios, que guardan tu envío y lo transmiten a nuestro correo institucional. Ese proveedor trata los datos únicamente por nuestra instrucción y para hacer posible el envío.",
    ],
  },
  {
    title: "En qué nos basamos para tratarlos",
    paragraphs: [
      "Tratamos los datos de los formularios sobre la base del consentimiento que otorgas al marcar la casilla antes de enviarlos. Puedes retirar ese consentimiento cuando quieras, sin que ello afecte al tratamiento realizado hasta ese momento.",
      ...(ANALYTICS_ENABLED
        ? [
            "Las estadísticas de uso no dependen de ese consentimiento: las tratamos porque tenemos un interés legítimo en saber cómo se usa el sitio para poder mejorarlo. Puedes oponerte en cualquier momento, del modo que se explica más arriba.",
          ]
        : []),
    ],
  },
  {
    title: "Cuánto tiempo los conservamos",
    paragraphs: [
      "Conservamos tu consulta mientras dure la conversación contigo y por un tiempo razonable después, de modo que podamos retomar el contacto si tú lo pides. Cuando ya no sea necesaria, la eliminamos.",
      "Los datos de la campaña «Cuán hermosos son los pies» los conservamos mientras dure la campaña y, después, mientras sigas en nuestra lista de noticias. Si te das de baja o nos pides eliminarlos, los borramos.",
      ...(ANALYTICS_ENABLED
        ? [
            `Los datos de uso del sitio se conservan durante ${ANALYTICS_RETENTION_MONTHS} meses. Pasado ese plazo se elimina el registro individual de cada visita y solo quedan totales agregados, que no permiten identificar a nadie.`,
          ]
        : []),
    ],
  },
  {
    title: "Tus derechos",
    paragraphs: [
      "Puedes pedirnos en cualquier momento que te digamos qué datos tuyos tenemos, que los corrijamos si están equivocados, o que los eliminemos por completo. Escríbenos y atenderemos tu solicitud.",
    ],
  },
  {
    title: "Enlaces a otros sitios",
    paragraphs: [
      "Algunas páginas enlazan a servicios que no administramos —entre ellos YouTube, Spotify, WhatsApp y los cursos de Movilicemos—. Cuando los abres, pasas a regirte por las políticas de privacidad de cada uno de ellos, no por esta.",
    ],
  },
  {
    title: "Cambios a esta política",
    paragraphs: [
      "Si cambiamos la forma en que tratamos tus datos, actualizaremos esta página. Te recomendamos revisarla cuando vuelvas a escribirnos.",
    ],
  },
];

export default function PrivacidadPage() {
  return (
    <main className="page-offset mx-auto max-w-4xl px-4 py-16">
      <nav className="mb-6 text-sm text-muted">
        <Link href="/" className="transition-colors hover:text-ink">
          Inicio
        </Link>
        {" / "}
        <span>Política de privacidad</span>
      </nav>
      <h1 className="font-heading text-4xl font-bold text-ink md:text-5xl">
        Política de privacidad
      </h1>
      <p className="mt-6 leading-relaxed text-muted">
        Esta política explica qué datos personales recogemos en misionessim.org,
        para qué los usamos y cómo puedes pedirnos que los eliminemos.{" "}
        {ANALYTICS_ENABLED ? (
          <>
            Recogemos datos en tres situaciones: cuando nos escribes desde el
            formulario de{" "}
            <Link href="/sirve-con-sim/" className="text-brand underline">
              Sirve con SIM
            </Link>
            , cuando usas el buscador y, de forma automática, mientras navegas
            por el sitio.
          </>
        ) : (
          <>
            Recogemos datos cuando nos escribes desde el formulario de{" "}
            <Link href="/sirve-con-sim/" className="text-brand underline">
              Sirve con SIM
            </Link>{" "}
            y, sin datos personales, cuando usas el buscador.
          </>
        )}
      </p>
      <div className="mt-10 space-y-10">
        {SECTIONS.map((s, i) => (
          <section key={s.title}>
            <h2 className="font-heading text-2xl font-bold text-brand">
              {i + 1}. {s.title}
            </h2>
            {s.paragraphs.map((p) => (
              <p key={p} className="mt-3 leading-relaxed text-muted">
                {p}
              </p>
            ))}
          </section>
        ))}
        <section>
          <h2 className="font-heading text-2xl font-bold text-brand">
            {SECTIONS.length + 1}. Cómo contactarnos
          </h2>
          <p className="mt-3 leading-relaxed text-muted">
            Para cualquier consulta sobre esta política o sobre tus datos,
            escríbenos a{" "}
            <a className="text-brand underline" href={`mailto:${CONTACT_EMAIL}`}>
              {CONTACT_EMAIL}
            </a>
            .
          </p>
        </section>
      </div>
    </main>
  );
}
