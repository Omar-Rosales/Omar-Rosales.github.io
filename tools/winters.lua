-- Keeps the two years of a winter, as in 1951-52, on one line. A browser may break a line after the hyphen, and a word
-- joiner after it prevents that. Only the text of the page is changed: its title, its description, links, code and raw
-- HTML stay as they are. A date such as 2026-12-18 and a range such as 1991-2020 are not winters and stay as they are too.
-- A page asks for it in its front matter:  filters: [../tools/winters.lua]
local JOINER = utf8.char(0x2060)

local function keep(el)
  local text, n = el.text:gsub("%f[%d%-](%d%d%d%d%-)(%d%d)%f[^%d%-]", "%1" .. JOINER .. "%2")
  if n > 0 then
    el.text = text
    return el
  end
end

-- Quarto keeps the text of the front matter in a hidden block while filters run, and puts it back afterwards. That block
-- is left alone, so that the description for search engines and for shared links has no hidden character.
function Pandoc(doc)
  for i, block in ipairs(doc.blocks) do
    if not (block.t == "Div" and block.identifier == "quarto-meta-markdown") then
      doc.blocks[i] = block:walk({ Str = keep })
    end
  end
  return doc
end
