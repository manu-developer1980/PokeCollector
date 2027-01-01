import React from "react";
import OperationsPanel from "./OperationsPanel";

/**
 * Ruta /admin. Antes montaba pestañas legacy (usuarios/suscripciones/
 * auditoría/ajustes) con datos mock, stubs y acciones inseguras.
 * Ahora es el panel de operaciones; /management-zone apunta al mismo.
 */
const AdminPanel: React.FC = () => <OperationsPanel />;

export default AdminPanel;
