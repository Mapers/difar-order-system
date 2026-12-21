import {
    Home,
    GitCompare,
    Users,
    Tags,
    Package,
    ShoppingCart,
    FileText,
    BarChart2,
    LineChart,
    GitBranch,
    BookOpen,
    Wallet,
    ShoppingBag,
    Receipt, GoalIcon, UserCog, Notebook, Gift, Map, Settings, FileDiff, CalendarClock,
    TrendingUp, ReceiptText, HandCoins, BadgePercent, ClipboardList,
    FileBarChart, FileSpreadsheet, FileCode2, FileCheck2, Truck, ListTree,
    BookText, Library, Landmark, Calculator, Database,
    Contact, DollarSign, Boxes, Percent, CalendarDays,
    Warehouse, PackagePlus, PackageMinus, CloudUpload, Megaphone
} from "lucide-react";

export interface NavItem {
    title: string;
    href: string;
    icon: React.ComponentType<{ className?: string }>;
    roles: Role[];
    children?: Omit<NavItem, "roles" | "children">[];
}

export const NAME_ROLES = {
    ADMIN: "Admin",
    VENDEDOR: "Vendedor",
    USUARIO: "Usuario",
    ADMIN_VENDEDOR: ["Admin", "Vendedor"],
    ADMIN_USUARIO: ["Admin", "Usuario"],
    ALL: ["Admin", "Vendedor", "Usuario"]
}

export type Role = (typeof NAME_ROLES)[keyof typeof NAME_ROLES];

export const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
    "/dashboard": Home,
    "/dashboard/clientes": Users,
    "/dashboard/lista-precios-lote": Tags,
    "/dashboard/productos": Package,
    "/dashboard/tomar-pedido": ShoppingCart,
    "/dashboard/mis-pedidos": FileText,
    "/dashboard/estados-pedidos": GitBranch,
    "/dashboard/comprobantes": Receipt,
    "/dashboard/comprobantes/procesar-nota-credito": FileDiff,
    "/dashboard/cronograma": CalendarClock,
    "/dashboard/contabilidad/libro-caja-bancos": Wallet,
    "/dashboard/contabilidad/registro-compras": ShoppingBag,
    "/dashboard/contabilidad/movimiento-subcuenta": BookOpen,
    "/dashboard/contabilidad/comision-ventas": HandCoins,
    "/dashboard/contabilidad/comision-cobranza": BadgePercent,
    "/dashboard/contabilidad/informes-registro-ventas": FileBarChart,
    "/dashboard/contabilidad/informes-registro-compras": FileSpreadsheet,
    "/dashboard/contabilidad/ple": FileCode2,
    "/dashboard/contabilidad/sire": FileCheck2,
    "/dashboard/contabilidad/informes-proveedores": Truck,
    "/dashboard/contabilidad/plan-contable": ListTree,
    "/dashboard/contabilidad/libro-diario": BookText,
    "/dashboard/contabilidad/libro-mayor": Library,
    "/dashboard/contabilidad/estados-financieros": Landmark,
    "/dashboard/contabilidad/cuentas-contables": Calculator,
    "/dashboard/contabilidad/catalogos": Database,
    "/dashboard/contabilidad/personas-empresas": Contact,
    "/dashboard/contabilidad/tipo-cambio": DollarSign,
    "/dashboard/contabilidad/articulos": Boxes,
    "/dashboard/contabilidad/igv": Percent,
    "/dashboard/contabilidad/anio-meses": CalendarDays,
    "/dashboard/reportes": BarChart2,
    "/dashboard/reportes/documento-cliente": LineChart,
    "/dashboard/reportes/cobrar-cliente": LineChart,
    "/dashboard/reportes/cobrar-vendedor": LineChart,
    "/dashboard/reportes/metas": GoalIcon,
    "/dashboard/reportes/ventas-totales": TrendingUp,
    "/dashboard/reportes/hoja-en-blanco": FileText,
    "/dashboard/reportes/toma-inventario": ClipboardList,
    "/dashboard/almacen": Warehouse,
    "/dashboard/almacen/ingresos": PackagePlus,
    "/dashboard/almacen/salidas": PackageMinus,
    "/dashboard/contabilidad/actualiza-ventas-app": CloudUpload,
    "/dashboard/contabilidad/actualizacion-contable": GitCompare,
    "/dashboard/recibo-cuenta-cliente": ReceiptText,
    "/dashboard/usuarios": UserCog,
    "/dashboard/roles": Notebook,
    "/dashboard/escalas-bonificaciones": Gift,
    "/dashboard/ofertas": Megaphone,
    "/dashboard/ruta-semanal": Map,
    "/dashboard/configuraciones": Settings,
};