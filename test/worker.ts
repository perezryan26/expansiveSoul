// Stand-in entry for unit tests (the real one is Astro's, built by `astro build`).
export default { fetch: () => new Response(null, { status: 404 }) };
