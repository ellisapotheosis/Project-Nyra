export const assetContract=Object.freeze({
  environment:Object.freeze({url:"/cinematic/nyra-command-deck.glb",clip:"NYRA_COMMAND_DECK_32S",camera:"CINEMATIC_CAMERA",anchor:"NYRA_CHARACTER_ROOT"}),
  // Commit only an approved local rig asset and update this explicit reference.
  // Never auto-discover, fetch user URLs, or publish an unfinished character.
  character:null,
  seconds:32,
});
export function validCharacterAsset(character) {
  return character===null || (
    typeof character==="object" &&
    character.url==="/cinematic/nyra-character.glb" &&
    character.clip==="NYRA_CHARACTER_32S"
  );
}
