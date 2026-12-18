import { client, readJsonOrThrow } from '../../api';
import { SimpleNameListTab, type SimpleNameRow } from './SimpleNameListTab';

export type CategoriaRow = SimpleNameRow;

interface CategoriasTabProps {
  categorias: CategoriaRow[];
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

export function CategoriasTab({ categorias, ...rest }: CategoriasTabProps) {
  return (
    <SimpleNameListTab
      idPrefix="cat"
      items={categorias}
      heading="Nueva categoría"
      fieldLabel="Nombre de la categoría"
      placeholder="Ej. Super, Salidas, Hogar, Transporte..."
      emptyText="Todavía no cargaste categorías."
      editTitle="Editar categoría"
      deleteTitle="Eliminar categoría"
      deleteDescription={(nombre) =>
        `¿Seguro que querés eliminar "${nombre}"? Los gastos existentes mantendrán su etiqueta actual.`
      }
      onCreate={async (nombre) => {
        const res = await client.api.config.categorias.$post({ json: { nombre } });
        await readJsonOrThrow(res);
      }}
      onUpdate={async (id, nombre) => {
        const res = await client.api.config.categorias[':id'].$patch({
          param: { id: String(id) },
          json: { nombre },
        });
        await readJsonOrThrow(res);
      }}
      onDelete={async (id) => {
        const res = await client.api.config.categorias[':id'].$delete({
          param: { id: String(id) },
        });
        await readJsonOrThrow(res);
      }}
      createdNotice="Categoría agregada"
      updatedNotice="Categoría actualizada"
      deletedNotice="Categoría eliminada"
      errorFallback="Error guardando categoría"
      {...rest}
    />
  );
}
