// The people who send photos, on the owner's settings page: a list, Add
// person, and for each one New key and Remove. A key is shown once, in the
// window that made it, with a button to copy it.

import { Button, Input, Label, Modal, TextField } from "@heroui/react";
import { useEffect, useState } from "react";
import { api, ApiError } from "./api";
import { Card, Confirm, StatusLine } from "./bits";
import { useT } from "./i18n";
import type { StringKey } from "../shared/strings";
import type { Person, PersonWithKey } from "../shared/types";

export function PeopleCard() {
  const { t } = useT();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [shown, setShown] = useState<PersonWithKey | null>(null);
  const [asking, setAsking] = useState<{ what: "key" | "remove"; person: Person } | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<StringKey | null>(null);

  async function load() {
    try {
      setPeople((await api.people()).people);
    } catch (error) {
      setSaid(error instanceof ApiError ? error.key : "error.somethingWentWrong");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function act(what: "key" | "remove", person: Person) {
    setAsking(null);
    setBusy(true);
    setSaid(null);
    try {
      if (what === "key") setShown(await api.newKey(person.id));
      else await api.removePerson(person.id);
      await load();
    } catch (error) {
      setSaid(error instanceof ApiError ? error.key : "error.couldNotSave");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">{t("people.title")}</h2>
        <Button variant="secondary" isDisabled={busy} onPress={() => setAdding(true)}>
          {t("people.add")}
        </Button>
      </div>

      {people && people.length > 0 && (
        <ul className="flex flex-col divide-y divide-border">
          {people.map((person) => (
            <li key={person.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="min-w-0 truncate font-medium">{person.nasUser}</span>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" isDisabled={busy} onPress={() => setAsking({ what: "key", person })}>
                  {t("people.newKey")}
                </Button>
                <Button size="sm" variant="danger-soft" isDisabled={busy} onPress={() => setAsking({ what: "remove", person })}>
                  {t("people.remove")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {said && <StatusLine text={t(said)} tone="danger" />}

      <Confirm
        isOpen={asking !== null}
        title={asking ? t(asking.what === "key" ? "people.newKeyAsk" : "people.removeAsk", { name: asking.person.nasUser }) : ""}
        confirmLabel={asking?.what === "key" ? t("people.newKey") : t("people.remove")}
        keepLabel={t("people.keep")}
        onConfirm={() => asking && void act(asking.what, asking.person)}
        onClose={() => setAsking(null)}
      />

      {adding && (
        <AddPerson
          onClose={() => setAdding(false)}
          onAdded={(made) => {
            setAdding(false);
            setShown(made);
            void load();
          }}
        />
      )}

      {shown && <ShowKey made={shown} onClose={() => setShown(null)} />}
    </Card>
  );
}

function AddPerson({ onClose, onAdded }: { onClose: () => void; onAdded: (made: PersonWithKey) => void }) {
  const { t } = useT();
  const [nasUser, setNasUser] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<StringKey | null>(null);

  async function add() {
    setBusy(true);
    setSaid(null);
    try {
      onAdded(await api.addPerson(nasUser.trim()));
    } catch (error) {
      setSaid(error instanceof ApiError ? error.key : "error.couldNotSave");
      setBusy(false);
    }
  }

  return (
    <Modal.Backdrop isOpen onOpenChange={(open) => !open && !busy && onClose()}>
      <Modal.Container placement="center">
        <Modal.Dialog className="sm:max-w-[400px]">
          <Modal.Header>
            <Modal.Heading>{t("people.add")}</Modal.Heading>
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-3">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (nasUser.trim() && !busy) void add();
              }}
            >
              <TextField fullWidth autoFocus name="nasUser" value={nasUser} onChange={setNasUser} isDisabled={busy} variant="secondary">
                <Label>{t("people.nasUser")}</Label>
                <Input autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
              </TextField>
            </form>
            <StatusLine text={said ? t(said) : ""} tone="danger" />
          </Modal.Body>
          <Modal.Footer className="flex flex-row justify-end gap-2">
            <Button variant="secondary" isDisabled={busy} onPress={onClose}>
              {t("people.cancel")}
            </Button>
            <Button isDisabled={!nasUser.trim() || busy} onPress={() => void add()}>
              {t("people.save")}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

/** The key, this once. Closing the window is the last anybody sees of it. */
function ShowKey({ made, onClose }: { made: PersonWithKey; onClose: () => void }) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(made.key);
      setCopied(true);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }

  return (
    <Modal.Backdrop isOpen isDismissable={false} onOpenChange={(open) => !open && onClose()}>
      <Modal.Container placement="center">
        <Modal.Dialog className="sm:max-w-[440px]">
          <Modal.Header>
            <Modal.Heading>{t("people.keyFor", { name: made.person.nasUser })}</Modal.Heading>
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-3">
            <TextField fullWidth isReadOnly name="key" value={made.key} variant="secondary">
              <Label>{t("people.key")}</Label>
              <Input className="font-mono text-xs" onFocus={(event) => event.currentTarget.select()} />
            </TextField>
            <StatusLine text={failed ? t("error.couldNotCopy") : ""} tone="danger" />
          </Modal.Body>
          <Modal.Footer className="flex flex-row justify-end gap-2">
            <Button variant="secondary" onPress={() => void copy()}>
              {copied ? t("people.copied") : t("people.copy")}
            </Button>
            <Button onPress={onClose}>{t("people.done")}</Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
