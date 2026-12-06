// The exact read-only queries from seed/shopify-source.md, parameterised with variables.
// Each was run against the live store through the Shopify connector (2026-12-05).

export const PAGE_SUFFIX = `query PageSuffix($q: String!) {
  pages(first: 1, query: $q) { nodes { id title handle templateSuffix } }
}`;

export const PRODUCT_SUFFIX = `query ProductSuffix($q: String!) {
  products(first: 1, query: $q) { nodes { id title handle templateSuffix } }
}`;

// Cheap existence check: filename + byte size, no body. NB: `size` comes back as a String.
export const THEME_FILE_SIZES = `query ThemeFileSizes($names: [String!]!) {
  themes(first: 1, roles: [MAIN]) { nodes { id name
    files(filenames: $names, first: 10) { nodes { filename size } } } }
}`;

export const THEME_FILE_BODY = `query ThemeFileBody($names: [String!]!) {
  themes(first: 1, roles: [MAIN]) { nodes { id name
    files(filenames: $names, first: 1) { nodes { filename size
      body { ... on OnlineStoreThemeFileBodyText { content } } } } } }
}`;

const MF_FIELDS = `type value
  reference {
    __typename
    ... on Metaobject { id type fields { key type value
      reference { __typename
        ... on MediaImage { id image { url width height } }
        ... on Video { id preview { image { url width height } } sources { url mimeType width height } } } } }
    ... on MediaImage { id image { url width height } }
    ... on Video { id preview { image { url width height } } sources { url mimeType width height } }
  }`;

export const PAGE_METAFIELD = `query PageMetafield($q: String!, $ns: String!, $key: String!) {
  pages(first: 1, query: $q) { nodes { handle metafield(namespace: $ns, key: $key) { ${MF_FIELDS} } } }
}`;

export const PRODUCT_METAFIELD = `query ProductMetafield($q: String!, $ns: String!, $key: String!) {
  products(first: 1, query: $q) { nodes { handle metafield(namespace: $ns, key: $key) { ${MF_FIELDS} } } }
}`;

export const MEDIA_NODE = `query MediaNode($id: ID!) {
  node(id: $id) {
    __typename
    ... on MediaImage { id image { url width height } }
    ... on Video { id sources { url mimeType width height } }
  }
}`;

export const FILES_BY_NAME = `query FilesByName($q: String!) {
  files(first: 10, query: $q) { nodes { __typename id alt
    ... on MediaImage { image { url width height } }
    ... on Video { sources { url mimeType width height } }
    ... on GenericFile { url } } }
}`;

// Catalog (read-only): every JSON template in the live theme, and which published page/product uses which.
export const THEME_TEMPLATES = `query ThemeTemplates($after: String) {
  themes(first: 1, roles: [MAIN]) { nodes { id name files(first: 250, after: $after, filenames: ["templates/*.json"]) {
    nodes { filename size } pageInfo { hasNextPage endCursor } } } }
}`;
export const PAGES_LIST = `query PagesList($after: String) {
  pages(first: 250, after: $after) { nodes { handle title templateSuffix isPublished } pageInfo { hasNextPage endCursor } }
}`;
export const PRODUCTS_LIST = `query ProductsList($after: String) {
  products(first: 250, after: $after, query: "status:active") { nodes { handle title templateSuffix onlineStoreUrl } pageInfo { hasNextPage endCursor } }
}`;
export const COLLECTIONS_LIST = `query CollectionsList($after: String) {
  collections(first: 250, after: $after) { nodes { handle title templateSuffix } pageInfo { hasNextPage endCursor } }
}`;

// Product images (read_products): the replacement-image library, searchable by alt text.
export const PRODUCT_IMAGES = `query ProductImages($after: String) {
  products(first: 50, after: $after, query: "status:active") {
    nodes { title handle media(first: 20) { nodes { ... on MediaImage { image { url altText width height } } } } }
    pageInfo { hasNextPage endCursor }
  }
}`;

// Every image in Shopify Files (needs read_files, read_themes or read_images; this app has read_themes). Shopify's own
// search matches file names but not alt text, so the list is cached and searched in the app.
export const FILES_IMAGES = `query FilesImages($after: String) {
  files(first: 250, after: $after, query: "media_type:IMAGE status:READY", sortKey: CREATED_AT, reverse: true) {
    nodes { ... on MediaImage { alt createdAt image { url width height } } }
    pageInfo { hasNextPage endCursor }
  }
}`;
