const fs = require('fs');
const words = require('./words');

// Function to validate and clean word list
function validateAndCleanWords() {
  console.log('Validating word list...');
  
  // Filter valid 6-letter words
  const validWords = words.filter(word => 
    typeof word === 'string' && 
    word.length === 6 && 
    /^[a-zA-Z]+$/.test(word)
  );
  
  // Find invalid words
  const invalidWords = words.filter(word => 
    !(typeof word === 'string' && 
    word.length === 6 && 
    /^[a-zA-Z]+$/.test(word))
  );
  
  // Remove duplicates
  const uniqueWords = [...new Set(validWords)];
  
  console.log(`Original word count: ${words.length}`);
  console.log(`Valid words: ${validWords.length}`);
  console.log(`Unique words: ${uniqueWords.length}`);
  console.log(`Invalid words: ${invalidWords.length}`);
  
  if (invalidWords.length > 0) {
    console.log('Invalid words found:', invalidWords);
  }
  
  return uniqueWords;
}

// Function to add new words to the list
function addWords(newWords) {
  const currentWords = require('./words');
  const validNewWords = newWords.filter(word => 
    typeof word === 'string' && 
    word.length === 6 && 
    /^[a-zA-Z]+$/.test(word) &&
    !currentWords.includes(word)
  );
  
  if (validNewWords.length > 0) {
    const updatedWords = [...currentWords, ...validNewWords];
    const uniqueWords = [...new Set(updatedWords)];
    
    // Write back to file
    const wordListContent = `module.exports = [\n  "${uniqueWords.join('", "')}"\n];`;
    fs.writeFileSync('./words.js', wordListContent, 'utf8');
    
    console.log(`Added ${validNewWords.length} new words`);
    console.log(`Total words: ${uniqueWords.length}`);
  } else {
    console.log('No new valid words to add');
  }
}

// Function to export word list statistics
function exportStats() {
  const validWords = validateAndCleanWords();
  
  const stats = {
    totalWords: validWords.length,
    wordLengths: {},
    startingLetters: {},
    endingLetters: {},
    commonPatterns: {}
  };
  
  validWords.forEach(word => {
    // Count word lengths
    const length = word.length;
    stats.wordLengths[length] = (stats.wordLengths[length] || 0) + 1;
    
    // Count starting letters
    const startLetter = word[0].toLowerCase();
    stats.startingLetters[startLetter] = (stats.startingLetters[startLetter] || 0) + 1;
    
    // Count ending letters
    const endLetter = word[word.length - 1].toLowerCase();
    stats.endingLetters[endLetter] = (stats.endingLetters[endLetter] || 0) + 1;
  });
  
  console.log('Word List Statistics:');
  console.log(JSON.stringify(stats, null, 2));
  
  return stats;
}

// Export functions
module.exports = {
  validateAndCleanWords,
  addWords,
  exportStats
};

// Run validation if script is run directly
if (require.main === module) {
  console.log('Word List Utility');
  console.log('================');
  
  const validWords = validateAndCleanWords();
  exportStats();
  
  console.log('\nValidation complete!');
}
