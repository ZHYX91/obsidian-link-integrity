# Link Integrity

[English](../../README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Русский](README.ru.md) · [Tiếng Việt](README.vi.md) · [العربية](README.ar.md)

Link Integrity te ayuda a encontrar enlaces que ya no funcionan y archivos sin conexiones válidas con otros archivos de tu bóveda de Obsidian. Muestra los problemas sin cambiar enlaces ni eliminar archivos.

## Requisitos y compatibilidad

- Obsidian 1.12.7 o posterior.
- Compatible con Obsidian para escritorio y móvil. Las pruebas formales distinguen el entorno de escritorio del emulador Android; los dispositivos Android físicos y iOS quedan fuera de ese alcance de validación.
- Solo comprueba el Vault actual. No revisa sitios web externos ni recursos remotos.

## Instalación

Abre **Ajustes → Complementos comunitarios → Buscar**, busca **Link Integrity** e instálalo. Si todavía no aparece en el catálogo, descarga `link-integrity-<version>.zip` desde la [última versión de GitHub](https://github.com/ZHYX91/obsidian-link-integrity/releases/latest).

Para una instalación manual, coloca `main.js`, `manifest.json` y `styles.css` en `Vault/.obsidian/plugins/link-integrity/`. Después, recarga Obsidian y activa Link Integrity. Al actualizar, sustituye solo esos tres archivos y conserva `data.json`, salvo que quieras restablecer la configuración.

## Uso

1. Activa Link Integrity en los complementos de la comunidad.
2. Ejecuta **Abrir Link Integrity** desde la paleta de comandos o abre la barra lateral desde la cinta de opciones.
3. Elige **Enlaces rotos** para encontrar destinos que faltan o **Archivos aislados** para revisar archivos sin conexiones. Selecciona un resultado para abrir su origen. Los filtros de archivos aislados solo cambian la vista actual y no modifican los valores predeterminados guardados.

El análisis al iniciar está desactivado de forma predeterminada. Abrir la barra lateral o revisar la nota actual crea el índice cuando hace falta. Si Obsidian restaura la barra lateral abierta o están activados los avisos dentro de las notas, el análisis puede empezar al abrir la bóveda. En los ajustes generales también puedes elegir **Crear índice** o **Reconstruir índice**.

Activa **Mostrar enlaces rotos en el texto** en **Enlaces rotos** para ver las marcas al leer o editar. La opción está desactivada por defecto y no cambia cómo se abren los enlaces. Ejecuta **Diagnosticar enlaces rotos de la nota actual** desde la paleta de comandos para ver las causas e ir al origen. Los enlaces que aún se están actualizando o cuya posición no es precisa quedan sin marcar; revísalos en la barra lateral.

### Cómo interpretar los resultados

Por ejemplo, si `A.md` enlaza a `[[B]]` y existe `B.md`, `A.md` no está aislado aunque nadie lo enlace. Si solo contiene `[[Missing]]` y no tiene otras conexiones válidas, aparecerá como aislado; revísalo antes de pensar en borrarlo.

Si `[[B#Plan]]` apunta a una nota `B.md` que existe pero no contiene el título `Plan`, los dos archivos están conectados. El título ausente aparece por separado entre los enlaces rotos.

Para encontrar notas a las que no apunta ningún otro archivo, activa el filtro «Archivos sin enlaces entrantes» en los ajustes y selecciónalo en la barra lateral. Está desactivado por defecto. Marca una plantilla independiente como «Aislamiento esperado» para quitarla del recuento principal de archivos aislados. Se conservan el archivo y los avisos de enlaces rotos.

## Capturas de pantalla

Revisa enlaces rotos y archivos aislados en una barra lateral compacta:

![Barra lateral de Link Integrity](../assets/link-integrity-overview-en.png)

![Archivos aislados agrupados por carpeta](../assets/link-integrity-isolated-en.png)

Gestiona el índice, las reglas de exclusión, los tipos de archivo y las reglas de aislamiento esperado en los ajustes de Obsidian:

![Configuración de Link Integrity](../assets/link-integrity-settings-en.png)

## Funciones

- Subraya opcionalmente los enlaces a archivos, encabezados o bloques cuya ausencia está confirmada con una línea ondulada de advertencia.
- Encuentra enlaces internos a archivos, encabezados y bloques que faltan en Markdown, incrustaciones, Frontmatter, Canvas y referencias explícitas de archivo en Bases.
- Encuentra archivos sin ninguna conexión entrante o saliente válida con otro archivo existente del Vault. Los enlaces al propio archivo y las URL externas no cuentan como conexiones del Vault.
- Avisa cuando un archivo aislado también contiene enlaces salientes rotos, para no confundirlo con un archivo que claramente pueda eliminarse.
- Las notas periódicas, plantillas, archivos archivados y elementos similares pueden marcarse como Aislamiento esperado. Esto solo cambia su clasificación en los resultados; no altera sus enlaces reales.
- Filtra archivos aislados por archivos de Obsidian, formatos de imagen, audio, vídeo, PDF y extensiones de adjuntos configuradas.
- Construye un índice completo cuando hace falta y lo mantiene actualizado automáticamente a medida que cambia el Vault.
- Abre cada problema en su origen cuando hay navegación precisa disponible. El análisis y la indexación se realizan de forma local.

Los resultados dinámicos de Bases no se tratan automáticamente como enlaces. Si existe el archivo de destino pero falta un encabezado o bloque, los archivos siguen considerándose conectados y se informa por separado de lo que falta.

## Ajustes

Encontrarás **Guía de uso** y **Informar de un problema** en **General → Ayuda y soporte**. La guía se abre en el idioma de la interfaz.

- **General**: idioma, análisis al inicio, vistas predeterminadas y acciones para crear o reconstruir el índice. El idioma predeterminado es **Seguir Obsidian**.
- **Enlaces rotos**: qué problemas se muestran y qué reglas de exclusión con nombre se aplican, con vista previa de coincidencias.
- **Archivos aislados**: tipos de archivo predeterminados, vista opcional sin enlaces entrantes, Aislamiento esperado, reglas de exclusión y reglas de aislamiento esperado.
- Las reglas de aislamiento esperado pueden combinar tipo de archivo, una carpeta o una carpeta con subcarpetas, formatos de fecha, patrones glob y expresiones regulares avanzadas. El ajuste de notas periódicas admite día, semana, mes, trimestre y año.

**Atención a las reglas avanzadas de exclusión:** «Aislamiento esperado» y las reglas que solo ocultan resultados no modifican las conexiones. La opción avanzada para excluir enlaces coincidentes del análisis de conexiones sí deja de contarlos; así, un archivo realmente conectado puede aparecer como aislado. Revisa las coincidencias antes de aplicarla.

Los ajustes y las reglas del usuario se guardan en `data.json`. El índice de enlaces calculado se mantiene en memoria y se vuelve a crear después de reiniciar.

Despliega una regla de exclusión o elige **Añadir regla de exclusión**. Configura **Ámbito**, **Criterio de coincidencia** y **Valor que buscar**, y pulsa **Vista previa**. Revisa las coincidencias, los ejemplos y el número de archivos y conexiones afectados antes de pulsar **Guardar**. Los cambios quedan en el borrador; **Cancelar** los descarta. Si cambia la regla o el índice, debes generar otra vista previa. Si no hay un índice actualizado, créalo primero en **General**. También puedes previsualizar una regla desactivada para ver qué afectaría al activarla.

## Limitaciones

- Link Integrity no elimina archivos ni reescribe enlaces. El texto incierto o ambiguo queda sin marcar; consulta la barra lateral para otros diagnósticos.
- Las URL externas están fuera de alcance y nunca se consultan por la red.
- Los resultados dinámicos de Bases no cuentan como conexiones directas entre archivos; solo cuentan las referencias explícitas.
- Las reglas de aislamiento esperado solo cambian la clasificación de archivos que ya están aislados. No ocultan enlaces rotos ni eliminan conexiones reales.

## Privacidad y seguridad

La indexación es local. Link Integrity no sube contenido del Vault, no requiere cuenta ni cambia texto. El índice derivado permanece en memoria.

## Desarrollo

[Documentación para desarrolladores](../README.md) · [Cómo contribuir](../../CONTRIBUTING.md) · [Registro de cambios](../../CHANGELOG.md) · [Política de seguridad](../../SECURITY.md)

Para desarrollar, usa Node.js `24.19.0` y npm `11.17.0`. Instala las dependencias fijadas con `npm ci`.

## Soporte

- [Q&A](https://github.com/ZHYX91/obsidian-link-integrity/discussions/categories/q-a): Preguntas de uso y configuración.
- [Ideas](https://github.com/ZHYX91/obsidian-link-integrity/discussions/categories/ideas): Ideas de funciones y flujos de trabajo todavía en discusión.
- [Show and tell](https://github.com/ZHYX91/obsidian-link-integrity/discussions/categories/show-and-tell): Consejos, flujos de trabajo y ejemplos.

Usa [GitHub Issues](https://github.com/ZHYX91/obsidian-link-integrity/issues/new/choose) para errores reproducibles y solicitudes concretas. No publiques rutas privadas del Vault, contenido de notas, ejemplos de diagnóstico ni información personal.

## Licencia

[MIT](../../LICENSE) © ZhengYX
