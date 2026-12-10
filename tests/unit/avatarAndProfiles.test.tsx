import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ItemMetaBadges } from "../../frontend/src/components/ItemMetaBadges";
import { MemberAvatar } from "../../frontend/src/components/MemberAvatar";
import { processAvatarFile } from "../../frontend/src/utils/avatarImage";

describe("MemberAvatar", () => {
  it("renders crisp 1-2 letter initials with preset class when no avatarUrl is set", () => {
    const { container } = render(
      <MemberAvatar name="Maya Lin" preset="amber" size="md" />
    );
    const avatar = container.querySelector(".hoot-avatar");
    expect(avatar).not.toBeNull();
    expect(avatar).toHaveClass("hoot-avatar--md");
    expect(avatar).toHaveClass("is-amber");
    expect(avatar).toHaveTextContent("ML");

    const single = render(<MemberAvatar name="Alex" preset="sage" size="sm" />);
    expect(single.container.querySelector(".hoot-avatar")).toHaveTextContent("A");
  });

  it("renders uploaded image cleanly when avatarUrl is present", () => {
    const { container } = render(
      <MemberAvatar
        name="Alex"
        preset="sage"
        avatarUrl="data:image/png;base64,iVBORw0KGgo="
        size="md"
      />
    );
    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    expect(img?.getAttribute("src")).toBe("data:image/png;base64,iVBORw0KGgo=");
  });

  it("integrates small member avatar alongside For <Name> in ItemMetaBadges", () => {
    const { container } = render(
      <ItemMetaBadges
        aisle="Beverages"
        member="Alex"
        memberAvatarPreset="slate"
      />
    );
    expect(screen.getByText(/for alex/i)).toBeInTheDocument();
    const miniAvatar = container.querySelector(".hoot-avatar--xs");
    expect(miniAvatar).not.toBeNull();
    expect(miniAvatar).toHaveClass("is-slate");
  });
});

describe("processAvatarFile", () => {
  it("rejects non-image files and files over 5 MB", async () => {
    const txtFile = new File(["hello"], "note.txt", { type: "text/plain" });
    await expect(processAvatarFile(txtFile)).rejects.toThrow(/image file/i);

    const bigBuffer = new Uint8Array(5 * 1024 * 1024 + 10);
    const bigImage = new File([bigBuffer], "huge.png", { type: "image/png" });
    await expect(processAvatarFile(bigImage)).rejects.toThrow(/5 MB/i);
  });

  it("reads valid image file into a data:image/ URL cleanly", async () => {
    const imgFile = new File([new Uint8Array([137, 80, 78, 71])], "pic.png", {
      type: "image/png",
    });
    const url = await processAvatarFile(imgFile);
    expect(url.startsWith("data:image/")).toBe(true);
  });
});
