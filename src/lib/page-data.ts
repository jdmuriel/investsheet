import { preloadData } from '$app/navigation';

let reads = 0;

/**
 * Datos de carga de una página, para mostrarla en una ventana emergente sin salir de la de debajo.
 * `preloadData` guarda lo que carga: cada lectura lleva su propio parámetro para que traiga los datos de ahora.
 */
export async function readPage(path: string, failure: string): Promise<{ data: Record<string, any> } | { error: string }> {
	const url = new URL(path, location.href);
	url.searchParams.set('lectura', `${Date.now()}-${++reads}`);
	const r = await preloadData(url.pathname + url.search);
	if (r.type === 'loaded' && r.status === 200) return { data: r.data };
	return { error: r.type === 'error' ? r.error.message : failure };
}
