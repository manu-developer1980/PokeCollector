import React from "react";
import OperationsPanel from "./OperationsPanel";

/**
 * Ruta /management-zone. Antes montaba pestañas con datos mock
 * (contenidos, noticias, precios Stripe) y estadísticas inventadas.
 * Ahora es el panel de operaciones, igual que /admin.
 */
const ManagementZone: React.FC = () => <OperationsPanel />;

export default ManagementZone;
