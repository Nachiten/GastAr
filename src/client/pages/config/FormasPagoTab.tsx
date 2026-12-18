import { client, readJsonOrThrow } from '../../api';
import { SimpleNameListTab, type SimpleNameRow } from './SimpleNameListTab';

export type FormaPagoRow = SimpleNameRow;

interface FormasPagoTabProps {
  formasPago: FormaPagoRow[];
  onReload: () => Promise<void>;
  onRefreshDashboard: () => void;
  onError: (msg: string | null) => void;
  onNotice: (msg: string) => void;
  onAskDelete: (opts: {
    title: string;
    description: string;
    onConfirm: () => Promise<void>;
  }) => void;
}

export function FormasPagoTab({ formasPago, ...rest }: FormasPagoTabProps) {
  return (
    <SimpleNameListTab
      idPrefix="fp"
      items={formasPago}
      heading="Nueva forma de pago / cuenta"
      subtitle="Se usa en gastos, templates de carga rápida y conciliación de saldos."
      fieldLabel="Nombre"
      placeholder="Ej. Efectivo, Santander, MP, PP..."
      emptyText="Todavía no cargaste formas de pago."
      editTitle="Editar forma de pago"
      deleteTitle="Eliminar forma de pago"
      deleteDescription={(nombre) =>
        `¿Seguro que querés eliminar "${nombre}"? Los gastos y saldos existentes mantendrán su etiqueta actual.`
      }
      onCreate={async (nombre) => {
        const res = await client.api.config['formas-pago'].$post({ json: { nombre } });
        await readJsonOrThrow(res);
      }}
      onUpdate={async (id, nombre) => {
        const res = await client.api.config['formas-pago'][':id'].$patch({
          param: { id: String(id) },
          json: { nombre },
        });
        await readJsonOrThrow(res);
      }}
      onDelete={async (id) => {
        const res = await client.api.config['formas-pago'][':id'].$delete({
          param: { id: String(id) },
        });
        await readJsonOrThrow(res);
      }}
      createdNotice="Forma de pago agregada"
      updatedNotice="Forma de pago actualizada"
      deletedNotice="Forma de pago eliminada"
      errorFallback="Error guardando forma de pago"
      {...rest}
    />
  );
}
