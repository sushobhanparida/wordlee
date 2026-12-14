import React, { useState, useEffect } from 'react';
import Board from './Board';
import Keyboard from './Keyboard';



const Game = ({ user }) => {
  const [solution, setSolution] = useState('');
  const [guesses, setGuesses] = useState(() => {
    const savedGuesses = localStorage.getItem('wordleeGuesses');
    return savedGuesses ? JSON.parse(savedGuesses) : Array(6).fill(null);
  });
  const [currentGuess, setCurrentGuess] = useState('');
  const [isGameOver, setIsGameOver] = useState(false);
  const [gameEndedThisSession, setGameEndedThisSession] = useState(false);
  const [shakeRow, setShakeRow] = useState(false);

    useEffect(() => {
    if (!user) return; // Don't fetch game state if user is not logged in

    const savedSolution = localStorage.getItem('wordleeSolution');
    if (savedSolution) {
      setSolution(savedSolution);
      // Check if the game was already over for today
      const savedIsGameOver = localStorage.getItem('wordleeIsGameOver');
      if (savedIsGameOver === 'true') {
        setIsGameOver(true);
      }
    } else {
      fetch(`https://wordlee-ldyx.onrender.com/api/word-of-the-day?userId=${user.id}`)
        .then(res => res.json())
        .then(data => {
          setSolution(data.word);
          localStorage.setItem('wordleeSolution', data.word);
          localStorage.setItem('wordleeGuesses', JSON.stringify(Array(6).fill(null)));
          localStorage.setItem('wordleeIsGameOver', 'false');
          setGuesses(Array(6).fill(null));
          setCurrentGuess('');
          setIsGameOver(false);
        })
        .catch(error => console.error('Error fetching word of the day:', error));
    }
  }, [user]); // Depend on user to refetch when user logs in

  useEffect(() => {
    localStorage.setItem('wordleeGuesses', JSON.stringify(guesses));
  }, [guesses]);

  useEffect(() => {
    localStorage.setItem('wordleeIsGameOver', isGameOver);
  }, [isGameOver]);

  const handleKeyPress = (key) => {
    if (isGameOver) return;

    if (key === 'Enter') {
      if (currentGuess.length === 6) {
        fetch('https://wordlee-ldyx.onrender.com/api/validate-word', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ word: currentGuess }),
        })
          .then(res => res.json())
          .then(data => {
            if (data.valid) {
              const newGuesses = [...guesses];
              const guessIndex = guesses.findIndex(val => val === null);
              newGuesses[guessIndex] = currentGuess;
              setGuesses(newGuesses);
              setCurrentGuess('');

              if (currentGuess === solution) {
                setIsGameOver(true);
                setGameEndedThisSession(true);
                alert('You won!');
              } else if (guessIndex === 5) {
                setIsGameOver(true);
                setGameEndedThisSession(true);
                alert(`You lost! The word was ${solution}`);
              }
            } else {
              console.log('Invalid word');
              setShakeRow(true);
              setTimeout(() => setShakeRow(false), 500); // Reset shake after 500ms
            }
          });
      }
    } else if (key === 'Backspace') {
      setCurrentGuess(currentGuess.slice(0, -1));
    } else if (currentGuess.length < 6 && /^[a-zA-Z]$/.test(key)) {
      setCurrentGuess(currentGuess + key.toLowerCase());
    }
  };

  useEffect(() => {
    const handleKeyDown = (event) => {
      handleKeyPress(event.key);
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleKeyPress]);

  useEffect(() => {
    if (gameEndedThisSession && user) {
      const gameStatus = guesses.includes(solution) ? 'won' : 'lost';

      // Trigger webhook only if it hasn't been triggered for today
      // The backend will handle the one-time trigger logic
      fetch('https://wordlee-ldyx.onrender.com/api/trigger-webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ userId: user.id, gameStatus, user, solution, guesses }),
      })
        .then(res => res.text())
        .then(message => console.log(message))
        .catch(error => console.error('Error triggering webhook:', error));
    }
  }, [gameEndedThisSession, user, solution, guesses]);

  useEffect(() => {
    if (isGameOver && user) {
      const gameStatus = guesses.includes(solution) ? 'won' : 'lost';
      fetch('https://wordlee-ldyx.onrender.com/api/save-game', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ userId: user.id, solution, guesses, gameStatus }),
      })
        .then(res => res.text())
        .then(message => console.log(message))
        .catch(error => console.error('Error saving game state:', error));
    }
  }, [isGameOver, user, solution, guesses]);

  return (
    <div>
      <Board guesses={guesses} currentGuess={currentGuess} solution={solution} shakeRow={shakeRow} />
      <Keyboard onKeyPress={handleKeyPress} guesses={guesses} solution={solution} isGameOver={isGameOver} />
    </div>
  );
};

export default Game;
