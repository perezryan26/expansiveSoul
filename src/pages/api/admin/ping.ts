// "Still active": middleware records every admin request, so there's nothing else to do.
import type { APIRoute } from 'astro';

export const POST: APIRoute = () => new Response(null, { status: 204 });
