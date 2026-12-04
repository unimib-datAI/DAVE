// Search for link targets in Wikipedia or Wikidata, for the "Add candidate"
// form. Pure helpers: request URLs, reply parsing, URI detection.

export const LINK_SOURCES = ['wikipedia', 'wikidata'] as const;
export type LinkSource = (typeof LINK_SOURCES)[number];

export type LinkSearchResult = {
  url: string;
  title: string;
  description: string;
};

export const SEARCH_LIMIT = 8;

/** A link to use as it is (with a scheme, www. or a domain and path); anything else is searched */
export const isUri = (text: string) =>
  /^(?:[a-z][a-z0-9+.-]*:\/\/\S+|(?:urn|mailto|doi):\S+|www\.\S+\.\S+|[\w-]+(?:\.[\w-]+)+\/\S*)$/i.test(
    text.trim()
  );

export function searchUrl(source: LinkSource, query: string, lang: 'en' | 'it') {
  const common = { format: 'json', formatversion: '2' };
  const [host, params] =
    source === 'wikipedia'
      ? [
          `${lang}.wikipedia.org`,
          {
            ...common,
            action: 'query',
            generator: 'search',
            gsrsearch: query,
            gsrlimit: String(SEARCH_LIMIT),
            prop: 'info|description',
            inprop: 'url',
          },
        ]
      : [
          'www.wikidata.org',
          {
            ...common,
            action: 'wbsearchentities',
            search: query,
            language: lang,
            uselang: lang,
            type: 'item',
            limit: String(SEARCH_LIMIT),
          },
        ];
  return `https://${host}/w/api.php?${new URLSearchParams(params)}`;
}

export function parseSearchReply(
  source: LinkSource,
  reply: any
): LinkSearchResult[] {
  // both APIs report errors in a successful HTTP reply
  if (reply?.error) throw new Error(reply.error.info ?? 'Search failed');
  if (source === 'wikipedia') {
    return [...(reply?.query?.pages ?? [])]
      .sort((a, b) => a.index - b.index)
      .map((page) => ({
        url: page.fullurl,
        title: page.title,
        description: page.description ?? '',
      }));
  }
  return (reply?.search ?? []).map((item: any) => ({
    url: `https://www.wikidata.org/wiki/${item.id}`,
    title: item.label ?? item.id,
    description: item.description ?? '',
  }));
}
