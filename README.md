# 🚀 Delicrunch - Expo SDK 54

## 📱 App de Marketplace Local con Stripe Connect

**Delicrunch** es una aplicación móvil de marketplace que conecta compradores con tiendas locales. Usa **Expo SDK 54** y ofrece pagos con tarjeta mediante **Stripe Connect Direct** con reparto 20/80, además de efectivo al recoger.

---

## ⚡ Inicio Rápido

### 🚀 Inicio Automático (Recomendado)

```bash
# Iniciar Backend y Expo con la configuración existente
./start-delicrunch.sh
```

El script inicia el Backend y Expo con las dependencias y variables ya configuradas. No escribe archivos `.env`, no reinicia la base de datos, no ejecuta seeds y no abre túneles. Las migraciones se aplican por separado con `npm run migrate:stripe` después de revisar la conexión y el respaldo del ambiente.

### 🔍 Diagnóstico de Problemas

```bash
# Ver estado del sistema y conectividad
./diagnose-connectivity.sh
```

### 🌐 Configurar Puertos Públicos (Solo Codespaces)

```bash
# Si tienes problemas de conexión desde tu dispositivo
./configure-public-ports.sh
```

### Requisitos Previos
- Node.js 22 LTS
- npm
- PostgreSQL configurado en `Backend/.env`
- Android con un development build o Expo Go, según las dependencias nativas que use el perfil

### 1. Clonar e Instalar

```bash
# Clonar el repositorio
git clone https://github.com/TheDevLogos/Delicrunch.git
cd Delicrunch

# Instalar dependencias del backend
cd Backend
npm ci --no-audit --no-fund

# Instalar dependencias del frontend
cd ../Frontend
npm ci --no-audit --no-fund
```

### 2. Iniciar la Aplicación

#### Opción A: Backend y Frontend juntos
```bash
./start-delicrunch.sh
```

#### Opción B: Inicio manual en dos terminales
```bash
cd Backend
npm start

cd Frontend
npm start
```

Luego escanea el código QR con **Expo Go** en tu dispositivo Android.

---

## 🎯 Características Principales

### Para Compradores
- 🏪 Explorar tiendas y productos locales
- 🛒 Carrito de compras y checkout
- 💳 Pagos integrados con Stripe
- 📍 Ubicación y mapas
- ⭐ Sistema de reseñas
- 📦 Historial de pedidos
- ❤️ Lista de favoritos

### Para Vendedores
- 📊 Panel de control del negocio
- 📦 Gestión de productos
- 💰 Gestión de pedidos
- 💳 Onboarding de Stripe
- 📈 Sistema de recompensas

---

## 📋 Stack Tecnológico

### Frontend (SDK 54)
- **Expo SDK**: 54.0.32
- **React**: 19.1.0
- **React Native**: 0.81.5
- **React Navigation**: 6.x (Stack, Tabs, Drawer)
- **Stripe React Native**: 0.85.1
- **React Native Maps**: 1.20.1
- **Axios**: HTTP client

### Backend
- **Node.js**: 22.x
- **Express**: 4.x
- **PostgreSQL**: Base de datos
- **JWT**: Autenticación
- **Bcrypt**: Hash de contraseñas
- **Stripe**: Pagos y Connect
- **Stripe Node**: 23.3.0

---

## 🗂️ Estructura del Proyecto

```
Delicrunch/
├── Backend/
│   ├── server.js              # Servidor Express
│   ├── controllers/           # Lógica de negocio
│   ├── routes/                # Rutas API
│   ├── middleware/            # Autenticación, errores
│   └── db/                    # Migraciones y seeds
│
├── Frontend/
│   ├── App.js                 # App principal
│   ├── app.json               # Configuración Expo SDK 54
│   ├── app/                   # Pantallas
│   ├── components/            # Componentes reutilizables
│   ├── navigation/            # Navegación
│   ├── contexts/              # Context API
│   └── services/              # API calls
│
└── scripts/
    ├── start-dev.sh           # Iniciar todo
    └── start-expo-sdk54.sh    # Solo frontend
```

---

## 🔧 Configuración

### Variables de Entorno

**Backend** (`Backend/.env`):
```env
DATABASE_URL=CONFIGURE_IN_PROVIDER
JWT_SECRET=CONFIGURE_IN_PROVIDER
STRIPE_ENABLED=false
STRIPE_CONNECT_ONBOARDING_ENABLED=false
STRIPE_SECRET_KEY=sk_test_replace_me
STRIPE_PUBLISHABLE_KEY=pk_test_replace_me
STRIPE_WEBHOOK_SECRET=whsec_replace_me
STRIPE_PLATFORM_WEBHOOK_SECRET=
STRIPE_PLATFORM_V2_WEBHOOK_SECRET=
PORT=5001
```

**Frontend** (`Frontend/.env`):
```env
EXPO_PUBLIC_API_URL=http://localhost:5001
EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_replace_me
```

---

## 📱 Navegación de la App

### Compradores (DrawerNavigator)

```
┌─────────────────────────┐
│   🏠 Home               │ → Catálogo de productos
│   👤 Mi Perfil          │ → Perfil del usuario
│   📦 Mis Pedidos        │ → Historial de compras
│   ⭐ Mis Reseñas        │ → Reseñas enviadas
│   ❤️  Favoritos         │ → Productos guardados
│   💰 Mis Recompensas    │ → Puntos y premios
│   💳 Métodos de Pago    │ → Tarjetas guardadas
│   🔍 Explorar           │ → Buscar tiendas
│   📍 Descubrir          │ → Mapa de tiendas
└─────────────────────────┘
```

### Vendedores (TabNavigator)

```
┌───────────────┬───────────────┬───────────────┐
│   📊 Panel    │  📦 Productos │  💰 Pedidos   │
└───────────────┴───────────────┴───────────────┘
```

---

## 🎨 Diseño

La app utiliza un sistema de diseño **neobrutalism** con:
- Colores vibrantes (naranja, cyan, púrpura)
- Bordes gruesos negros
- Sombras pronunciadas
- Tipografía bold

---

## 🔐 Autenticación

El sistema de autenticación incluye:
- Registro de usuarios (Buyer/Merchant)
- Login con JWT
- Recuperación de contraseña
- Protección de rutas por rol
- Tokens de sesión persistentes

---

## 💳 Integración de Pagos

### Stripe Connect
- Cargo directo en la cuenta conectada de cada comercio
- Comisión de aplicación 20% para DeliCrunch y 80% para el comercio
- Onboarding alojado con Accounts v2
- Webhooks firmados de cuentas conectadas, plataforma y notificaciones Accounts v2

### Stripe Payments
- PaymentSheet en Android y Payment Element en web
- Tarjetas guardadas por comercio con consentimiento
- Vencimiento de reservas, devolución de inventario y reembolso de comisión
- Conciliación de tarifas reales, devoluciones y disputas

La integración vive en `feat/stripe-connect-delicrunch-direct` y permanece desactivada para cobros productivos hasta completar [el plan de cierre](Backend/PLAN_CIERRE_STRIPE_CONNECT.md). La guía técnica está en [Backend/STRIPE_CONNECT_DIRECT.md](Backend/STRIPE_CONNECT_DIRECT.md).

---

## 📚 Documentación Adicional

- [**Actualización a SDK 54**](EXPO_SDK_54_UPGRADE.md) - Detalles de la migración
- [**Guía de Navegación**](DRAWER_NAVIGATOR_GUIDE.md) - Implementación del Drawer
- [**Sistema de Reseñas**](REVIEWS_SYSTEM.md) - Documentación de reviews
- [**Guía de Inicio**](QUICK_START.md) - Setup rápido
- [**Estado del Sistema**](SYSTEM_STATUS.md) - Features completados

---

## 🐛 Solución de Problemas

### La app no inicia en Expo Go
1. Verifica que Expo Go esté actualizado (versión 2.31.0+)
2. Asegúrate de estar en la misma red WiFi
3. Limpia la caché:
   ```bash
   cd Frontend
   npx expo start --clear
   ```

### Error "Cannot find module 'react-native-worklets/plugin'"
Este error ya está resuelto. Si aparece, verifica:
1. Que `react-native-worklets@0.5.1` esté instalado
2. Que exista el archivo `babel.config.js`
3. Limpia la caché: `rm -rf .expo && npx expo start --clear`

Ver [solución completa](Frontend/WORKLETS_FIX.md) para más detalles.

### Error de conexión con el backend
1. Verifica que el backend esté corriendo en el puerto 3000
2. Asegúrate de que `EXPO_PUBLIC_API_URL` tenga la IP correcta
3. Verifica que no haya firewall bloqueando

### Error "Port 8081 already in use"
```bash
pkill -f "expo start"
npx expo start
```

### Problemas con dependencias
```bash
cd Frontend
rm -rf node_modules .expo
npm cache clean --force
npm install
```

---

## 🚀 Deployment

### Backend
- Puede desplegarse en Railway, Render, DigitalOcean
- Requiere PostgreSQL
- Configurar variables de entorno

### Frontend
- Puede construirse con EAS Build
- Publicar en Google Play / App Store
- O usar Expo Go para desarrollo

---

## 📚 Workflow de Desarrollo

Este proyecto utiliza un **Workflow Orchestration Framework** para garantizar calidad y eficiencia.

### 🎯 Revisión Diaria

```bash
# Al iniciar sesión, ejecutar:
./workflow-review.sh
```

Este script muestra:
- 📋 Tareas pendientes y completadas
- 📚 Lecciones importantes aprendidas
- 🔍 Estado del proyecto
- 🚀 Comandos rápidos

### 📁 Sistema de Gestión

- **[WORKFLOW_GUIDELINES.md](WORKFLOW_GUIDELINES.md)** - Guidelines completas del workflow (300+ líneas)
- **[tasks/todo.md](tasks/todo.md)** - Lista de tareas activas
- **[tasks/lessons.md](tasks/lessons.md)** - Lecciones aprendidas y reglas de prevención
- **[tasks/PROJECT_CONTEXT.md](tasks/PROJECT_CONTEXT.md)** - Estado completo del proyecto
- **[tasks/README.md](tasks/README.md)** - Cómo usar el sistema de gestión

### ⭐ Principios Clave

1. **Plan Mode Default** - Planificar antes de implementar (tareas 3+ pasos)
2. **Verification Before Done** - Nunca marcar completo sin probar
3. **Self-Improvement Loop** - Aprender de errores y documentar lecciones
4. **Demand Elegance** - Buscar soluciones simples y elegantes
5. **Autonomous Bug Fixing** - Resolver bugs autónomamente

### ✅ Checklist Pre-Commit

Antes de cada commit:
- [ ] ¿Funciona correctamente? (tests, logs, pruebas)
- [ ] ¿El código es limpio y mantenible?
- [ ] ¿Cambios mínimos y necesarios?
- [ ] ¿Aprobaría esto un ingeniero senior?
- [ ] ¿Actualizado `tasks/lessons.md` con aprendizajes?

---

## 🤝 Contribuir

1. Fork el proyecto
2. Crea una rama feature (`git checkout -b feature/nueva-funcionalidad`)
3. Commit tus cambios (`git commit -am 'Agregar nueva funcionalidad'`)
4. Push a la rama (`git push origin feature/nueva-funcionalidad`)
5. Abre un Pull Request

---

## 📄 Licencia

Este proyecto está bajo la licencia 0BSD - ver el archivo LICENSE para más detalles.

---

## 👥 Soporte

Si tienes problemas o preguntas:
1. Revisa la [documentación](EXPO_SDK_54_UPGRADE.md)
2. Busca en issues existentes
3. Crea un nuevo issue con detalles

---

## ✨ Actualizado

**Fecha**: 2 de enero de 2026  
**Versión**: Expo SDK 54.0.30  
**Estado**: ✅ Producción

---

**Hecho con ❤️ para conectar comunidades locales**
