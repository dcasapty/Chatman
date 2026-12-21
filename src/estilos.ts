/** La hoja de estilos del panel. Sistema plano, letra del sistema (sin fuentes de terceros), contraste AA. */
export const ESTILOS = `
:root{--tinta:#14213d;--tenue:#4a5568;--fondo:#f4f5f7;--papel:#fff;--linea:#d5d9e0;--acento:#0b4fd6;
--verde:#e3f4e8;--verde-t:#14532d;--azul:#e2ecff;--azul-t:#143a8c;--ambar:#fdf0cf;--ambar-t:#6b4500;
--naranja:#fde4d3;--naranja-t:#7a2e0e;--gris:#e8eaee;--gris-t:#3b4252;--rojo:#b42318}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:var(--tinta);background:var(--fondo)}
a{color:var(--acento)}
a:focus-visible,button:focus-visible,select:focus-visible,input:focus-visible,summary:focus-visible{outline:3px solid var(--acento);outline-offset:2px}
code{font:.9em ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow-wrap:anywhere}
.cabecera{display:flex;flex-wrap:wrap;align-items:center;gap:8px 24px;padding:12px 20px;background:var(--tinta);color:#fff}
.marca{font-weight:700;font-size:1.25rem;color:#fff;text-decoration:none;letter-spacing:.02em}
nav{display:flex;flex-wrap:wrap;align-items:center;gap:8px 20px;flex:1}
nav ul{display:flex;flex-wrap:wrap;gap:4px 16px;list-style:none;margin:0;padding:0;flex:1}
nav a{color:#fff;text-decoration:none;padding:6px 2px;border-bottom:3px solid transparent}
nav a[aria-current=page]{border-bottom-color:#fff;font-weight:600}
nav a:hover{border-bottom-color:#9fb4e8}
nav form{margin:0}
.enlace{background:none;border:0;color:#fff;font:inherit;text-decoration:underline;cursor:pointer;padding:6px 2px}
main{max-width:1200px;margin:0 auto;padding:20px}
h1{font-size:1.6rem;line-height:1.25;margin:8px 0 12px}
h2{font-size:1.15rem;margin:0 0 10px}
h3{font-size:1rem;margin:14px 0 6px}
.entrada{color:var(--tenue);margin:0 0 16px}
.tenue{color:var(--tenue);font-size:.9rem}
.tarjeta{background:var(--papel);border:1px solid var(--linea);border-radius:8px;padding:16px;margin:0 0 16px}
.angosta{max-width:420px;margin:40px auto}
.rejilla{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px;align-items:start}
.rejilla .tarjeta{margin:0}
.rejilla.dos{margin-bottom:16px}
.dato{margin:4px 0}
.punto{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:4px;background:var(--gris-t)}
.punto.verde{background:#1a7f37}.punto.ambar{background:#b7791f}.punto.rojo{background:var(--rojo)}.punto.gris{background:#8a93a3}
.cifras{display:flex;flex-wrap:wrap;gap:4px 18px;margin:10px 0 0}
.resumen{border-top:1px solid var(--linea);margin-top:12px}
progress{width:100%;height:10px;appearance:none;border:0;border-radius:5px;background:var(--gris);overflow:hidden}
progress::-webkit-progress-bar{background:var(--gris)}
progress::-webkit-progress-value{background:#1a7f37}
progress::-moz-progress-bar{background:#1a7f37}
.cuentas{display:flex;flex-wrap:wrap;gap:6px 12px;margin:8px 0 0}
.cuenta{text-decoration:none;color:var(--tinta);white-space:nowrap}
.cuenta:hover strong{text-decoration:underline}
.chip{display:inline-block;padding:1px 8px;border-radius:10px;font-size:.85rem;font-weight:600;white-space:nowrap;background:var(--gris);color:var(--gris-t)}
.chip.igual{background:var(--verde);color:var(--verde-t)}
.chip.unica{background:var(--azul);color:var(--azul-t)}
.chip.atrasada{background:var(--ambar);color:var(--ambar-t)}
.chip.distinta{background:var(--naranja);color:var(--naranja-t)}
.chip.no_aplica{text-decoration:line-through}
.filtros{display:flex;flex-wrap:wrap;align-items:end;gap:10px 14px;background:var(--papel);border:1px solid var(--linea);border-radius:8px;padding:12px;margin:0 0 14px}
.filtros label,.angosta label{display:flex;flex-direction:column;gap:2px;font-size:.9rem;color:var(--tenue)}
select,input{font:inherit;color:var(--tinta);background:#fff;border:1px solid #8a93a3;border-radius:6px;padding:7px 8px;min-height:40px;max-width:100%}
button{font:inherit;font-weight:600;color:#fff;background:var(--acento);border:0;border-radius:6px;padding:8px 16px;min-height:40px;cursor:pointer}
button.enlace{font-weight:400;background:none;min-height:0}
.angosta form{display:flex;flex-direction:column;gap:10px}
.aviso{background:var(--naranja);color:var(--naranja-t);border-radius:6px;padding:8px 10px}
.desliza{overflow-x:auto;background:var(--papel);border:1px solid var(--linea);border-radius:8px;margin:0 0 16px}
.tarjeta .desliza{border:0;margin:0}
table.matriz{border-collapse:collapse;width:100%;min-width:560px}
.matriz th,.matriz td{text-align:left;vertical-align:top;padding:8px 10px;border-bottom:1px solid var(--linea)}
.matriz thead th{background:#eceef2;position:sticky;top:0;white-space:nowrap}
.matriz tbody th{font-weight:400;max-width:420px}
.matriz tbody tr:hover{background:#f8f9fb}
.nombres,.archivos{margin:0;padding-left:18px}
.nombres li{margin:3px 0}
.archivos{columns:2 320px;font-size:.9rem}
details{margin:8px 0}
summary{cursor:pointer;color:var(--acento)}
.leyenda ul{list-style:none;padding:0;margin:8px 0}
.leyenda li{margin:4px 0}
dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 12px;margin:8px 0 0}
dt{color:var(--tenue)}dd{margin:0}
@media (max-width:600px){main{padding:14px}h1{font-size:1.35rem}.filtros label{flex:1 1 140px}}
`;
