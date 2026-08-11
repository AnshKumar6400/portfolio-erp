shadcn/ui primitives

Four primitives are bundled in the initial scaffold: button, card, input, label.
After `pnpm install`, run the registry command once to install the rest:

  pnpm dlx shadcn@latest init
  pnpm dlx shadcn@latest add \
    table dialog dropdown-menu sheet sidebar navigation-menu \
    toast badge separator switch select textarea checkbox \
    radio-group calendar popover command form alert skeleton tabs

The shadcn CLI overwrites files here with the latest registry output — keep manual
tweaks confined to component imports / class merges so re-running `add` is safe.
