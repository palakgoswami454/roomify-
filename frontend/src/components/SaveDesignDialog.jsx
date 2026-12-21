import { useEffect, useState } from "react";
import Modal from "./Modal";
import { useDesign } from "../context/DesignContext";
import { useToast } from "../context/ToastContext";
import { ROOM_BY_ID, STYLE_BY_ID } from "../lib/constants";

/** Name and save the current design to this browser. */
export default function SaveDesignDialog({ open, onClose }) {
  const { design, save } = useDesign();
  const { notify } = useToast();
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    const fallback = `${STYLE_BY_ID[design.setup.style]?.label} ${ROOM_BY_ID[design.setup.roomType]?.label.toLowerCase()}`;
    setName(design.name || fallback);
    setError("");
  }, [open, design.name, design.setup.style, design.setup.roomType]);

  const submit = (event) => {
    event.preventDefault();
    if (!name.trim()) {
      setError("Give the design a name.");
      return;
    }
    if (name.trim().length > 60) {
      setError("Keep the name under 60 characters.");
      return;
    }
    try {
      save(name);
      notify(design.id ? "Changes saved." : "Design saved. Find it under Saved designs.");
      onClose();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={design.id ? "Save changes" : "Save design"}
      subtitle="Saved in this browser, including your floor plan and room photo.">
      <form onSubmit={submit} noValidate>
        <label className="block">
          <span className="label">Design name</span>
          <input
            className="field mt-2"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError("");
            }}
            maxLength={80}
            autoFocus
            aria-invalid={Boolean(error)}
          />
        </label>
        {error && <p className="mt-2 text-sm text-alert" role="alert">{error}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary">{design.id ? "Save changes" : "Save design"}</button>
        </div>
      </form>
    </Modal>
  );
}
