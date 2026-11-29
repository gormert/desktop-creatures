const spider = { name: "spider", baseSpeed: 85, isScared: false };
function getCurrentSpeed(entity) {
  if (entity.isScared) {
    return entity.baseSpeed * 2.5;
  }
  return entity.baseSpeed;
}
console.log("Normal:", getCurrentSpeed(spider));
spider.isScared = true;
console.log("Scared:", getCurrentSpeed(spider));
