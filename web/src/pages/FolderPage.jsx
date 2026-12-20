// A smart folder: everything saved about one topic, from every category.
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Pencil, Sparkles, Trash2 } from 'lucide-react';
import { useFolder } from '../features/hooks.js';
import { api } from '../lib/api.js';
import { ItemList } from '../components/ItemList.jsx';
import { FolderDialog } from '../components/FolderDialog.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import { useToast } from '../components/Toasts.jsx';

export function FolderPage() {
  const { folderId } = useParams();
  const { data, isLoading, error, isFetching } = useFolder(folderId);
  const [editing, setEditing] = useState(false);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();

  if (error) return <div className="empty">{error.message}</div>;
  const folder = data?.folder;

  const takeOut = {
    id: 'remove',
    label: 'Take out of this folder',
    run: async (ids) => {
      await api.post(`/folders/${folderId}/remove`, { ids });
      await qc.invalidateQueries({ queryKey: ['items', 'folder', folderId] });
      return `Took ${ids.length} out. Sortbox won't add ${ids.length === 1 ? 'it' : 'them'} back.`;
    },
  };

  return (
    <>
      <div className="list-head">
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="section-label">
            <Sparkles size={12} style={{ verticalAlign: '-1px' }} /> Smart folder
          </div>
          <h1 className="page-title">{folder?.name || '…'}</h1>
          {folder?.about && <p className="muted" style={{ fontSize: 13 }}>{folder.about}</p>}
        </div>
        {folder && (
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="btn btn-sm" onClick={() => setEditing(true)}>
              <Pencil size={13} /> Edit
            </button>
            <button
              className="btn btn-sm btn-ghost"
              aria-label="Delete folder"
              onClick={async () => {
                const ok = await confirm({
                  tone: 'danger',
                  title: `Delete ${folder.name}?`,
                  message: 'Only the folder goes. Your saved items stay where they are.',
                  confirmLabel: 'Delete folder',
                });
                if (!ok) return;
                try {
                  await api.del(`/folders/${folder.id}`);
                  await qc.invalidateQueries({ queryKey: ['folders'] });
                  toast.show('Folder deleted');
                  navigate('/');
                } catch (err) {
                  toast.show(err.message);
                }
              }}
            >
              <Trash2 size={13} />
            </button>
          </div>
        )}
      </div>

      {folder && (
        <p className="meta">
          {isFetching && !isLoading ? 'Checking for new items…' : `${data.items.length} item${data.items.length === 1 ? '' : 's'}`} · Fills up on its
          own as you save. Select items to take them out.
        </p>
      )}

      <ItemList
        items={data?.items}
        loading={isLoading}
        extraActions={[takeOut]}
        empty={
          <div className="empty">
            <b>Nothing here yet</b>
            <p className="muted">
              Nothing you saved matches “{folder?.name}” yet. Save something about it, or add a few words under Edit to say what belongs here.
              You can also select items anywhere and pick More → Add to smart folder.
            </p>
          </div>
        }
      />
      {editing && <FolderDialog folder={folder} onClose={() => setEditing(false)} />}
    </>
  );
}
