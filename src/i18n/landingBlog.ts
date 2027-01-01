// Textos de la home europea y del blog (fase B, 2027-01-01).
// Viven aparte de locales/*.json para no reescribir esos archivos enteros;
// src/i18n/index.ts los fusiona sobre las traducciones existentes.
export const landingBlogEs = {
  common: {
    skipToContent: "Saltar al contenido",
    retry: "Reintentar",
    loadingPage: "Cargando página…",
  },
  navigation: {
    blog: "Blog",
    home: "Inicio",
    mainNav: "Navegación principal",
    changeLanguage: "Cambiar idioma",
  },
  landing: {
    seoTitle: "Completa tus sets en EUR | PokéCollector",
    seoDescription:
      "Tracker web para el coleccionista europeo: qué te falta para cerrar cada set, cuánto cuesta completarlo en euros y avisos cuando baje. Cartas en español, sin escáner.",
    hero: {
      badge: "Para el coleccionista europeo",
      title: "Completa tus sets en EUR, sin hacer cuentas a mano",
      subtitle:
        "PokéCollector es el tracker web en español e inglés pensado para cerrar sets comprando en Europa: qué huecos te quedan, cuánto costaría completarlos en euros y un aviso cuando una carta que buscas baje.",
      ctaPrimary: "Crear cuenta gratis",
      ctaSecondary: "Ver planes",
      ctaDashboard: "Ir a mi panel",
      note: "Sin escáner y sin arte oficial: una herramienta de escritorio para colecciones que se completan carta a carta.",
      mockTitle: "Ejemplo de seguimiento de un set",
      mockSet: "Tu expansión en curso",
      mockProgress: "78 % completado",
      mockMissing: "Te faltan 34 cartas",
      mockCost: "Coste de cierre en EUR, con fuente y fecha",
      mockWants: "Wants list lista para Cardmarket",
      mockSpanish: "Variante en español seguida aparte",
      mockAlert: "Alerta activa si baja una de las que faltan",
      mockDisclaimer: "Panel ilustrativo, no son datos de tu colección.",
    },
    features: {
      badge: "Por qué Europa",
      title: "Lo que un tracker pensado para EE. UU. no te da",
      subtitle:
        "Precios en dólares, catálogos solo en inglés y cero contexto de compra europeo. Esto va de lo contrario.",
      items: [
        {
          title: "Coste de completar el master set",
          description:
            "El centro no es lo que ya tienes, es el hueco: cuántas cartas faltan y cuánto costaría cerrar el set en euros, con el envío en mente.",
        },
        {
          title: "Wants list para Cardmarket",
          description:
            "Tu lista de faltas preparada para el mercado donde realmente compra el coleccionista europeo, no una lista genérica para copiar a mano.",
        },
        {
          title: "Precios EUR con histórico",
          description:
            "Referencias en euros con fuente y fecha, y un histórico diario propio que crece solo: para ver si algo baja de verdad o solo lo parece.",
        },
        {
          title: "Cartas impresas en español",
          description:
            "El idioma de impresión como eje de la colección y del set, no como una nota al pie. Si coleccionas en español, se sigue en español.",
        },
        {
          title: "Alertas de bajada",
          description:
            "Aviso cuando una carta de tu lista de deseos o de los huecos de tu set baja, para comprar con cabeza y no por impulso.",
        },
        {
          title: "Web, en escritorio, en tu idioma",
          description:
            "Sin app que instalar ni escáner que pelear: importar, exportar y revisar la colección en pantalla grande, en español o en inglés.",
        },
      ],
    },
    how: {
      badge: "Cómo funciona",
      title: "Tres pasos y a completar",
      steps: [
        {
          title: "1. Registra lo que tienes",
          description:
            "Busca las cartas, añádelas a tu colección con su idioma y variante, y marca las que buscas en tu lista de deseos.",
        },
        {
          title: "2. Mira el hueco y su coste",
          description:
            "Cada set te enseña qué falta, tu porcentaje y el coste estimado de cerrarlo en EUR con precios de referencia fechados.",
        },
        {
          title: "3. Compra cuando compense",
          description:
            "Lleva tus faltas a Cardmarket con la wants list y deja que las alertas te avisen de las bajadas en vez de refrescar precios a mano.",
        },
      ],
    },
    pricing: {
      badge: "Precios",
      title: "Empieza gratis, paga si te ahorra dinero",
      subtitle:
        "El plan gratuito sirve para probar con tu colección real. Los de pago amplían límites y funciones; el detalle completo está en la página de planes.",
      perMonth: "/mes",
      free: "Gratis",
      cta: "Ver planes y precios",
      popular: "El habitual",
    },
    faq: {
      badge: "Preguntas frecuentes",
      title: "Antes de registrarte",
      items: [
        {
          question: "¿Necesito escanear mis cartas?",
          answer:
            "No. PokéCollector es web-first: buscas, importas y gestionas desde el navegador. Si tu único uso es escanear una carta suelta para saber cuánto vale, hay apps gratuitas mejores para eso; esto está pensado para completar sets.",
        },
        {
          question: "¿De dónde salen los precios en euros?",
          answer:
            "De referencias del mercado europeo, con la fuente y la fecha siempre a la vista. Son precios orientativos para decidir compras, no una tasación ni una promesa de revalorización.",
        },
        {
          question: "¿Sirve si colecciono cartas en español?",
          answer:
            "Sí, es uno de los ejes del proyecto: el idioma de impresión se registra y se sigue como parte del set, en vez de valorar tu copia española como si fuera la inglesa.",
        },
        {
          question: "¿Esto es oficial de Pokémon?",
          answer:
            "No. Es una herramienta no oficial para coleccionistas, sin afiliación con Nintendo ni The Pokémon Company y sin usar su arte en la marca.",
        },
        {
          question: "¿Puedo cancelar cuando quiera?",
          answer:
            "Sí. Puedes bajar al plan gratuito o cancelar la suscripción desde tu cuenta; tu colección no desaparece por dejar de pagar.",
        },
      ],
    },
    blogTeaser: {
      badge: "Blog",
      title: "Guías para completar sets en Europa",
      subtitle:
        "Costes de master set, Cardmarket frente a TCGplayer y coleccionar en español, explicado sin humo de inversión.",
      cta: "Leer el blog",
    },
    cta: {
      title: "Tu próximo set, cerrado con números claros",
      subtitle:
        "Crea la cuenta gratuita, mete las cartas que ya tienes y mira cuánto te falta de verdad para completarlo.",
      primary: "Crear cuenta gratis",
      secondary: "Explorar cartas",
    },
  },
  blog: {
    seoTitle: "Blog | PokéCollector",
    seoDescription:
      "Guías evergreen para el coleccionista europeo: coste de completar un master set, precios Cardmarket en EUR y cartas impresas en español.",
    title: "Blog",
    subtitle:
      "Guías prácticas para completar sets comprando en Europa. Sin precios mágicos ni promesas de inversión.",
    readMore: "Leer artículo",
    backToBlog: "Volver al blog",
    publishedOn: "Publicado el",
    updatedOn: "Actualizado el",
    minutes: "min de lectura",
    empty: "Todavía no hay artículos publicados.",
    notFoundTitle: "Este artículo no existe (todavía)",
    notFoundBody:
      "Puede que el enlace esté mal o que el artículo aún no se haya publicado. En el listado están todos los disponibles.",
    ctaTitle: "¿Completando un set ahora mismo?",
    ctaBody:
      "Registra lo que tienes, mira qué te falta y cuánto costaría cerrarlo en euros.",
    ctaButton: "Crear cuenta gratis",
    languageNote:
      "Los artículos se publican primero en español; la versión en inglés llegará artículo a artículo.",
  },
};

export const landingBlogEn: typeof landingBlogEs = {
  common: {
    skipToContent: "Skip to content",
    retry: "Retry",
    loadingPage: "Loading page…",
  },
  navigation: {
    blog: "Blog",
    home: "Home",
    mainNav: "Main navigation",
    changeLanguage: "Change language",
  },
  landing: {
    seoTitle: "Complete your sets in EUR | PokéCollector",
    seoDescription:
      "A web tracker for European collectors: what you still need to close each set, what completing it costs in euros, and alerts when a card drops. Spanish prints included, no scanner.",
    hero: {
      badge: "Built for European collectors",
      title: "Complete your sets in EUR, no spreadsheet maths",
      subtitle:
        "PokéCollector is the Spanish/English web tracker for closing sets bought in Europe: which gaps remain, what finishing them would cost in euros, and an alert when a card you need drops.",
      ctaPrimary: "Create a free account",
      ctaSecondary: "See plans",
      ctaDashboard: "Go to my dashboard",
      note: "No scanner, no official artwork: a desktop tool for collections completed one card at a time.",
      mockTitle: "Example set tracking",
      mockSet: "Your set in progress",
      mockProgress: "78% complete",
      mockMissing: "34 cards to go",
      mockCost: "Completion cost in EUR, with source and date",
      mockWants: "Wants list ready for Cardmarket",
      mockSpanish: "Spanish print tracked separately",
      mockAlert: "Alert on if a missing card drops",
      mockDisclaimer: "Illustrative panel, not your collection data.",
    },
    features: {
      badge: "Why Europe",
      title: "What a US-first tracker doesn't give you",
      subtitle:
        "Dollar prices, English-only catalogues and no European buying context. This is the opposite.",
      items: [
        {
          title: "Master set completion cost",
          description:
            "The focus is not what you own, it's the gap: how many cards are missing and what closing the set would cost in euros, shipping included in the thinking.",
        },
        {
          title: "Cardmarket wants list",
          description:
            "Your missing cards prepared for the marketplace European collectors actually buy from, not a generic list to copy by hand.",
        },
        {
          title: "EUR prices with history",
          description:
            "Euro references with source and date, plus our own daily history that grows by itself, so you can tell a real drop from noise.",
        },
        {
          title: "Spanish-printed cards",
          description:
            "Print language as a first-class axis of your collection and your set, not a footnote. Collect in Spanish, track in Spanish.",
        },
        {
          title: "Price-drop alerts",
          description:
            "A heads-up when a wishlist card or a set gap drops, so you buy calmly instead of on impulse.",
        },
        {
          title: "Web, desktop, your language",
          description:
            "No app to install and no scanner to fight: import, export and review your collection on a big screen, in Spanish or English.",
        },
      ],
    },
    how: {
      badge: "How it works",
      title: "Three steps to a closed set",
      steps: [
        {
          title: "1. Log what you own",
          description:
            "Search cards, add them with their print language and variant, and mark the ones you are hunting on your wishlist.",
        },
        {
          title: "2. See the gap and its cost",
          description:
            "Each set shows what is missing, your percentage and the estimated EUR cost to finish it, with dated reference prices.",
        },
        {
          title: "3. Buy when it makes sense",
          description:
            "Take your gaps to Cardmarket with the wants list and let alerts flag the drops instead of refreshing prices by hand.",
        },
      ],
    },
    pricing: {
      badge: "Pricing",
      title: "Start free, pay if it saves you money",
      subtitle:
        "The free plan is enough to try it with your real collection. Paid plans raise limits and add features; full details live on the pricing page.",
      perMonth: "/month",
      free: "Free",
      cta: "See plans and pricing",
      popular: "Most common",
    },
    faq: {
      badge: "FAQ",
      title: "Before you sign up",
      items: [
        {
          question: "Do I need to scan my cards?",
          answer:
            "No. PokéCollector is web-first: you search, import and manage from the browser. If all you want is scanning a single card to price it, free apps do that better; this is built for completing sets.",
        },
        {
          question: "Where do the euro prices come from?",
          answer:
            "From European market references, always shown with source and date. They are guidance for buying decisions, not an appraisal and not a promise of appreciation.",
        },
        {
          question: "Does it work for Spanish-printed cards?",
          answer:
            "Yes, it is a core axis of the project: print language is recorded and tracked as part of the set, instead of pricing your Spanish copy as if it were English.",
        },
        {
          question: "Is this official Pokémon software?",
          answer:
            "No. It is an unofficial collector tool, not affiliated with Nintendo or The Pokémon Company, and it uses none of their artwork in its branding.",
        },
        {
          question: "Can I cancel anytime?",
          answer:
            "Yes. Downgrade to the free plan or cancel from your account; your collection does not vanish when you stop paying.",
        },
      ],
    },
    blogTeaser: {
      badge: "Blog",
      title: "Guides to completing sets in Europe",
      subtitle:
        "Master set costs, Cardmarket vs TCGplayer and collecting in Spanish, explained without investment hype.",
      cta: "Read the blog",
    },
    cta: {
      title: "Your next set, closed with clear numbers",
      subtitle:
        "Create the free account, add the cards you already own and see what finishing it really takes.",
      primary: "Create a free account",
      secondary: "Explore cards",
    },
  },
  blog: {
    seoTitle: "Blog | PokéCollector",
    seoDescription:
      "Evergreen guides for European collectors: master set completion costs, Cardmarket EUR prices and Spanish-printed cards.",
    title: "Blog",
    subtitle:
      "Practical guides to completing sets while buying in Europe. No magic prices, no investment promises.",
    readMore: "Read article",
    backToBlog: "Back to the blog",
    publishedOn: "Published on",
    updatedOn: "Updated on",
    minutes: "min read",
    empty: "No articles published yet.",
    notFoundTitle: "This article does not exist (yet)",
    notFoundBody:
      "The link may be wrong or the article is not published yet. The index lists everything available.",
    ctaTitle: "Completing a set right now?",
    ctaBody:
      "Log what you own, see what is missing and what closing it would cost in euros.",
    ctaButton: "Create a free account",
    languageNote:
      "Articles are published in Spanish first; English versions will follow article by article.",
  },
};
