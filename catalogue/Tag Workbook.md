# Tag workbook

This is the human-readable map of the vocabulary. The source of truth is [[data/taxonomy.yaml]]; update both if you add tags here.

> [!info] How the facets behave
> Tags **within one group** combine with **OR** (Arknights *or* Love and Deepspace). **Different groups** combine with **AND** (Arknights *and* Fantasy). The small `not` button on any tag excludes it. Filters sync to the URL, so a filtered view can be bookmarked.

## Naming rules

- `group/slug` — one slash, lowercase, hyphens instead of spaces.
- Groups used by the prototype: `fandom`, `character`, `pairing`, `theme`, `trait`, `content`, `format`.
- If a tag describes the same idea at a different scope, make a new key rather than changing the old one. Keep `character/teacher` for a role and add `character/grace` once a name is known.
- Add a description for every tag: it appears in the filter tooltip, the Tags page, and the tag’s own page.

## Fandom

| Tag key | Label |
| --- | --- |
| `fandom/arknights` | Arknights |
| `fandom/love-and-deepspace` | Love and Deepspace |
| `fandom/original` | Original |

## Characters

| Tag key | Label |
| --- | --- |
| `character/silverash` | SilverAsh |
| `character/doctor` | The Doctor |
| `character/zayne` | Zayne |
| `character/mc` | MC |
| `character/caleb` | Caleb |
| `character/teacher` | Teacher |

## Pairings

| Tag key | Label |
| --- | --- |
| `pairing/silverash-x-doctor` | SilverAsh × The Doctor |
| `pairing/zayne-x-mc-x-caleb` | Zayne × MC × Caleb |

## Themes

| Tag key | Label |
| --- | --- |
| `theme/fantasy` | Fantasy |
| `theme/romance` | Romance |
| `theme/school-life` | School life |
| `theme/workplace` | Workplace |

## Traits & props

| Tag key | Label |
| --- | --- |
| `trait/animal-ears` | Animal ears |
| `trait/tail` | Tail |
| `trait/white-hair` | White hair |
| `trait/pink-hair` | Pink hair |
| `trait/blue-eyes` | Blue eyes |
| `trait/gloves` | Gloves |
| `trait/blindfold` | Blindfold |
| `trait/glasses` | Glasses |
| `trait/black-hair` | Black hair |
| `trait/brown-hair` | Brown hair |
| `trait/white-shirt` | White shirt |
| `trait/necktie` | Necktie |
| `trait/necklace` | Necklace |
| `trait/school-uniform` | School uniform |
| `trait/bob-cut` | Bob cut |
| `trait/office-wear` | Office wear |
| `trait/stockings` | Stockings |
| `trait/collar` | Collar |
| `trait/hijab` | Hijab |
| `trait/short-hair` | Short hair |
| `trait/shirt` | Shirt |

## Content notes

| Tag key | Label |
| --- | --- |
| `content/r18` | R18 |
| `content/hetero` | Hetero |
| `content/solo-female` | Solo female |
| `content/group` | Group |

## Format

| Tag key | Label |
| --- | --- |
| `format/doujinshi` | Doujinshi |
| `format/series` | Series |
| `format/color-cover` | Colour cover |
| `format/fanbook` | Fanbook |

## Tags worth adding as the catalogue grows

These are suggestions, not live tags. Add them to [[data/taxonomy.yaml]] when you first need one.

| Group | Suggested keys |
| --- | --- |
| `language` | `language/english`, `language/japanese`, `language/indonesian` |
| `format` | `format/anthology`, `format/one-shot`, `format/webtoon`, `format/zine` |
| `content` | `content/nsfw-cover`, `content/duology`, `content/digital`, `content/print`, `content/read`, `content/unread` |
| `trait` | `trait/suit`, `trait/maid`, `trait/fantasy-armor`, `trait/eyepatch`, `trait/ponytail` |
| `theme` | `theme/slow-burn`, `theme/enemies-to-lovers`, `theme/domestic`, `theme/au` |

## Authoring recipe

```yaml
  "language/english":
    label: English
    description: English-language edition or interior.
```

Keep the two-space indent under `tags:`. Quote the key. Then use `language/english` in the note’s `tags` property. Done — the filter rail, Tags page, and `/tags/language/english/` page are generated on the next Hugo build.
