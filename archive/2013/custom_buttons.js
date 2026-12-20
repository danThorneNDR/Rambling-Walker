	/*Variables*/ 		
 		var map;


      function startControls(controlDiv, map) {

        
        controlDiv.style.padding = '5px';

        // Set CSS for the control border
        var startUI = document.createElement('div');
        startUI.style.backgroundColor = 'white';
        startUI.style.borderStyle = 'solid';
        startUI.style.borderWidth = '2px';
        startUI.style.cursor = 'pointer';
        startUI.style.textAlign = 'center';
        startUI.title = 'Click to start tracking';
        controlDiv.appendChild(startUI);

        // Set CSS for the control interior
        var startText = document.createElement('div');
        startText.style.fontFamily = 'Arial,sans-serif';
        startText.style.fontSize = '12px';
        startText.style.paddingLeft = '4px';
        startText.style.paddingRight = '4px';
        startText.innerHTML = '<b>Track</b>';
        startUI.appendChild(startText);
        
			/*Set up event listeners for custom controls*/
        google.maps.event.addDomListener(startUI, 'click', function(){
			start()        	
        	});        
        }
        
        function pauseControls(controlDiv, map) {
        
		  controlDiv.style.padding = '5px';        
        
        // Set CSS for the control border
        var pauseUI = document.createElement('div');
        pauseUI.style.backgroundColor = 'white';
        pauseUI.style.borderStyle = 'solid';
        pauseUI.style.borderWidth = '2px';
        pauseUI.style.cursor = 'pointer';
        pauseUI.style.textAlign = 'center';
        pauseUI.title = 'Click to pause tracking';
        controlDiv.appendChild(pauseUI);

        // Set CSS for the control interior
        var pauseText = document.createElement('div');
        pauseText.style.fontFamily = 'Arial,sans-serif';
        pauseText.style.fontSize = '12px';
        pauseText.style.paddingLeft = '4px';
        pauseText.style.paddingRight = '4px';
        pauseText.innerHTML = '<b>Pause</b>';
        pauseUI.appendChild(pauseText);

         /*Set up event listeners for custom controls*/      	
        	google.maps.event.addDomListener(pauseUI, 'click', function(){
			pauseTrack()       	
        	});
      }
      
      function loc(controlDiv, map) {

        
        controlDiv.style.padding = '5px';

        // Set CSS for the control border
        var startUI = document.createElement('div');
        startUI.style.backgroundColor = 'white';
        startUI.style.borderStyle = 'solid';
        startUI.style.borderWidth = '2px';
        startUI.style.cursor = 'pointer';
        startUI.style.textAlign = 'center';
        startUI.title = 'Find Location';
        controlDiv.appendChild(startUI);

        // Set CSS for the control interior
        var startText = document.createElement('div');
        startText.style.fontFamily = 'Arial,sans-serif';
        startText.style.fontSize = '12px';
        startText.style.paddingLeft = '4px';
        startText.style.paddingRight = '4px';
        startText.innerHTML = '<b>Location</b>';
        startUI.appendChild(startText);
        
        
         /*Set up event listeners for custom controls*/
        google.maps.event.addDomListener(startUI, 'click', function(){
			getLocation()        	
        	});
        	
      }
      
      function reset(controlDiv, map) {

        
        controlDiv.style.padding = '5px';

        // Set CSS for the control border
        var startUI = document.createElement('div');
        startUI.style.backgroundColor = 'white';
        startUI.style.borderStyle = 'solid';
        startUI.style.borderWidth = '2px';
        startUI.style.cursor = 'pointer';
        startUI.style.textAlign = 'center';
        startUI.title = 'Reset Map';
        controlDiv.appendChild(startUI);

        // Set CSS for the control interior
        var startText = document.createElement('div');
        startText.style.fontFamily = 'Arial,sans-serif';
        startText.style.fontSize = '12px';
        startText.style.paddingLeft = '4px';
        startText.style.paddingRight = '4px';
        startText.innerHTML = '<b>Reset Map</b>';
        startUI.appendChild(startText);
        
        
         /*Set up event listeners for custom controls*/
        google.maps.event.addDomListener(startUI, 'click', function(){
			initialize()        	
        	});
        	
      }
      