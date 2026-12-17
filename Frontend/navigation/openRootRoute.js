/**
 * Abre una pantalla registrada en el Stack raíz aunque el botón viva dentro
 * de un Tab Navigator. React Navigation resuelve algunas rutas por el
 * navegador más cercano; navegar explícitamente al padre evita no-ops en
 * Android, especialmente después de cerrar un Modal.
 */
export function navigateInRoot(navigation, routeName, params) {
  const parent = navigation?.getParent?.();
  if (parent?.navigate) {
    parent.navigate(routeName, params);
    return;
  }
  navigation.navigate(routeName, params);
}
